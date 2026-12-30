// Windows services Sheaf needs beyond pkg/ui: the open dialog, and file and image data on the
// clipboard. The preview's images decode in Blood (`pkg/image`), as on Linux.
//
// Every call that produces data leaves it in one shared result buffer and returns its length;
// Blood then copies it out with sheaf_native_take. All calls run on the main thread, between
// UI turns, so the buffer needs no locking.

#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <wincodec.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// A windowed program: Explorer opens no console beside it. (`ld_flags` in package.blood does not
// take these.)
#pragma comment(linker, "/SUBSYSTEM:WINDOWS")
#pragma comment(linker, "/ENTRY:mainCRTStartup")

static uint8_t *g_buf = NULL;
static size_t g_len = 0;
static size_t g_cap = 0;

static void reset(void) {
    free(g_buf);
    g_buf = NULL;
    g_len = 0;
    g_cap = 0;
}

static BOOL append(const void *bytes, size_t len) {
    if (len == 0) return TRUE;
    if (len > g_cap - g_len) {
        size_t cap = g_len + len > g_cap * 2 ? g_len + len : g_cap * 2;
        uint8_t *grown = realloc(g_buf, cap);
        if (!grown) return FALSE;
        g_buf = grown;
        g_cap = cap;
    }
    memcpy(g_buf + g_len, bytes, len);
    g_len += len;
    return TRUE;
}

// Adds a path to the result buffer as UTF-8, one per line.
static void append_path(const WCHAR *path) {
    int n = WideCharToMultiByte(CP_UTF8, 0, path, -1, NULL, 0, NULL, NULL);
    if (n <= 1) return;
    char *utf8 = malloc((size_t)n);
    if (!utf8) return;
    WideCharToMultiByte(CP_UTF8, 0, path, -1, utf8, n, NULL, NULL);
    if (g_len == 0 || append("\n", 1)) append(utf8, (size_t)n - 1);
    free(utf8);
}

// Copies the result buffer into `out` (as much as fits) and returns the full length.
int64_t sheaf_native_take(uint8_t *out, size_t cap) {
    size_t n = g_len < cap ? g_len : cap;
    if (n > 0) memcpy(out, g_buf, n);
    return (int64_t)g_len;
}

// Whether a standard handle can be written to. Explorer can leave a monitor handle in its place.
static BOOL writable(DWORD which) {
    HANDLE h = GetStdHandle(which);
    return h && h != INVALID_HANDLE_VALUE && GetFileType(h) != FILE_TYPE_UNKNOWN;
}

// Nothing shows what the program prints: it was started from Explorer or a shortcut.
static BOOL g_unseen = FALSE;

// Sheaf is a windowed program, so it starts without a console. When it was started from a
// terminal, its messages still belong there; redirected output is left alone.
__attribute__((constructor)) static void use_parent_console(void) {
    if (writable(STD_OUTPUT_HANDLE) || writable(STD_ERROR_HANDLE)) return;
    if (!AttachConsole(ATTACH_PARENT_PROCESS)) {
        g_unseen = TRUE;
        return;
    }
    FILE *f;
    freopen_s(&f, "CONOUT$", "w", stdout);
    freopen_s(&f, "CONOUT$", "w", stderr);
}

// Shows an error in a message box, unless a terminal or redirected output already has it (a
// script must not wait on a dialog).
void sheaf_native_alert(const uint8_t *text, size_t len) {
    if (!g_unseen || len == 0 || len > 65536) return;
    WCHAR *wide = calloc(len + 1, sizeof(WCHAR));
    if (!wide) return;
    MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)len, wide, (int)len);
    MessageBoxW(NULL, wide, L"Sheaf", MB_OK | MB_ICONERROR | MB_SETFOREGROUND);
    free(wide);
}

// The user's Documents (0) or Downloads (1) folder, wherever OneDrive or the user moved it.
int64_t sheaf_native_known_folder(int32_t which) {
    reset();
    WCHAR *path = NULL;
    if (SUCCEEDED(SHGetKnownFolderPath(which == 0 ? &FOLDERID_Documents : &FOLDERID_Downloads, 0, NULL, &path))) append_path(path);
    CoTaskMemFree(path);
    return (int64_t)g_len;
}

// Runs the open dialog over the active window. Leaves the chosen paths, one per line, in the
// result buffer; 0 when cancelled, -2 when the dialog cannot open.
int64_t sheaf_native_pick_files(int32_t multiple) {
    reset();
    HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    int64_t result = -2;
    IFileOpenDialog *dlg = NULL;
    HRESULT hr = CoCreateInstance(&CLSID_FileOpenDialog, NULL, CLSCTX_INPROC_SERVER,
        &IID_IFileOpenDialog, (void **)&dlg);
    if (SUCCEEDED(hr)) {
        FILEOPENDIALOGOPTIONS opts = 0;
        IFileOpenDialog_GetOptions(dlg, &opts);
        opts |= FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST | FOS_NOCHANGEDIR;
        if (multiple) opts |= FOS_ALLOWMULTISELECT;
        IFileOpenDialog_SetOptions(dlg, opts);
        IFileOpenDialog_SetTitle(dlg, L"Attach File");
        hr = IFileOpenDialog_Show(dlg, GetActiveWindow());
        if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) result = 0;
        IShellItemArray *items = NULL;
        if (SUCCEEDED(hr) && SUCCEEDED(IFileOpenDialog_GetResults(dlg, &items))) {
            DWORD count = 0;
            IShellItemArray_GetCount(items, &count);
            for (DWORD i = 0; i < count; i++) {
                IShellItem *item = NULL;
                if (FAILED(IShellItemArray_GetItemAt(items, i, &item))) continue;
                WCHAR *path = NULL;
                if (SUCCEEDED(IShellItem_GetDisplayName(item, SIGDN_FILESYSPATH, &path))) {
                    append_path(path);
                    CoTaskMemFree(path);
                }
                IShellItem_Release(item);
            }
            IShellItemArray_Release(items);
            result = (int64_t)g_len;
        }
        IFileOpenDialog_Release(dlg);
    }
    if (SUCCEEDED(com)) CoUninitialize();
    return result;
}

// Another program (a clipboard manager) can hold the clipboard for a moment.
static BOOL open_clipboard(void) {
    for (int i = 0; i < 10; i++) {
        if (OpenClipboard(NULL)) return TRUE;
        Sleep(10);
    }
    return FALSE;
}

// Files copied in Explorer: their paths, one per line; 0 when the clipboard holds none.
int64_t sheaf_native_pasteboard_files(void) {
    reset();
    if (!IsClipboardFormatAvailable(CF_HDROP) || !open_clipboard()) return 0;
    HDROP drop = (HDROP)GetClipboardData(CF_HDROP);
    if (drop) {
        UINT count = DragQueryFileW(drop, 0xFFFFFFFFu, NULL, 0);
        for (UINT i = 0; i < count; i++) {
            UINT len = DragQueryFileW(drop, i, NULL, 0);
            WCHAR *path = calloc((size_t)len + 1, sizeof(WCHAR));
            if (!path) break;
            if (DragQueryFileW(drop, i, path, len + 1) > 0) append_path(path);
            free(path);
        }
    }
    CloseClipboard();
    return (int64_t)g_len;
}

// Encodes `source` as PNG into the result buffer.
static HRESULT keep_png(IWICImagingFactory *wic, IWICBitmapSource *source) {
    IStream *stream = NULL;
    IWICBitmapEncoder *enc = NULL;
    IWICBitmapFrameEncode *frame = NULL;
    HRESULT hr = CreateStreamOnHGlobal(NULL, TRUE, &stream);
    if (SUCCEEDED(hr)) hr = IWICImagingFactory_CreateEncoder(wic, &GUID_ContainerFormatPng, NULL, &enc);
    if (SUCCEEDED(hr)) hr = IWICBitmapEncoder_Initialize(enc, stream, WICBitmapEncoderNoCache);
    if (SUCCEEDED(hr)) hr = IWICBitmapEncoder_CreateNewFrame(enc, &frame, NULL);
    if (SUCCEEDED(hr)) hr = IWICBitmapFrameEncode_Initialize(frame, NULL);
    if (SUCCEEDED(hr)) hr = IWICBitmapFrameEncode_WriteSource(frame, source, NULL);
    if (SUCCEEDED(hr)) hr = IWICBitmapFrameEncode_Commit(frame);
    if (SUCCEEDED(hr)) hr = IWICBitmapEncoder_Commit(enc);
    STATSTG stat;
    HGLOBAL mem = NULL;
    if (SUCCEEDED(hr)) hr = IStream_Stat(stream, &stat, STATFLAG_NONAME);
    if (SUCCEEDED(hr)) hr = GetHGlobalFromStream(stream, &mem);
    if (SUCCEEDED(hr)) {
        const void *bytes = GlobalLock(mem);
        if (!bytes || !append(bytes, (size_t)stat.cbSize.QuadPart)) hr = E_OUTOFMEMORY;
        if (bytes) GlobalUnlock(mem);
    }
    if (frame) IWICBitmapFrameEncode_Release(frame);
    if (enc) IWICBitmapEncoder_Release(enc);
    if (stream) IStream_Release(stream);
    return hr;
}

// A bitmap as PNG. Its alpha byte is ignored: screenshots often leave it 0.
static void keep_bitmap(HBITMAP bitmap) {
    HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    IWICImagingFactory *wic = NULL;
    IWICBitmap *source = NULL;
    HRESULT hr = CoCreateInstance(&CLSID_WICImagingFactory, NULL, CLSCTX_INPROC_SERVER,
        &IID_IWICImagingFactory, (void **)&wic);
    if (SUCCEEDED(hr)) hr = IWICImagingFactory_CreateBitmapFromHBITMAP(wic, bitmap, NULL, WICBitmapIgnoreAlpha, &source);
    if (SUCCEEDED(hr)) hr = keep_png(wic, (IWICBitmapSource *)source);
    if (FAILED(hr)) reset();
    if (source) IWICBitmap_Release(source);
    if (wic) IWICImagingFactory_Release(wic);
    if (SUCCEEDED(com)) CoUninitialize();
}

// A copied image (a screenshot, an image copied from a browser) as PNG bytes; 0 when the
// clipboard holds text or no image, so text pastes keep working (Office adds a picture of
// copied text and cells).
int64_t sheaf_native_pasteboard_image(void) {
    static const uint8_t signature[8] = { 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n' };
    reset();
    if (IsClipboardFormatAvailable(CF_UNICODETEXT) || !open_clipboard()) return 0;
    // Browsers and the Snipping Tool offer PNG bytes, which keep transparency.
    HANDLE png = GetClipboardData(RegisterClipboardFormatW(L"PNG"));
    if (png) {
        size_t len = GlobalSize(png);
        const void *bytes = GlobalLock(png);
        if (bytes && len > sizeof signature && memcmp(bytes, signature, sizeof signature) == 0) append(bytes, len);
        if (bytes) GlobalUnlock(png);
    }
    if (g_len == 0) {
        // Windows makes a CF_BITMAP from whichever bitmap format was copied.
        HBITMAP bitmap = (HBITMAP)GetClipboardData(CF_BITMAP);
        if (bitmap) keep_bitmap(bitmap);
    }
    CloseClipboard();
    return (int64_t)g_len;
}

int64_t sheaf_native_decode_image(const uint8_t *data, size_t len, uint32_t max_w, uint32_t max_h) {
    (void)data; (void)len; (void)max_w; (void)max_h;
    return 0;
}
void sheaf_native_image_dims(uint32_t *out, size_t n) {
    for (size_t i = 0; i < n; i++) out[i] = 0;
}
