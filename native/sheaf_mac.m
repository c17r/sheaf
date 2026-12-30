// macOS services Sheaf needs beyond pkg/ui: the open panel, file and image data on the general
// pasteboard, and image decoding (ImageIO) for the preview.
//
// Every call that produces data leaves it in one shared result buffer and returns its length;
// Blood then copies it out with sheaf_native_take. All calls run on the main thread, between
// UI turns, so the buffer needs no locking.

#import <AppKit/AppKit.h>
#import <ImageIO/ImageIO.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static uint8_t *g_buf = NULL;
static size_t g_len = 0;
static uint32_t g_dims[4];

static int64_t keep(const void *bytes, size_t len) {
    free(g_buf);
    g_buf = NULL;
    g_len = 0;
    if (len == 0) return 0;
    g_buf = malloc(len);
    if (!g_buf) return -1;
    memcpy(g_buf, bytes, len);
    g_len = len;
    return (int64_t)len;
}

static int64_t keep_paths(NSArray<NSURL *> *urls) {
    NSMutableString *out = [NSMutableString string];
    for (NSURL *u in urls) {
        if (!u.isFileURL || u.path.length == 0) continue;
        if (out.length > 0) [out appendString:@"\n"];
        [out appendString:u.path];
    }
    NSData *d = [out dataUsingEncoding:NSUTF8StringEncoding];
    return keep(d.bytes, d.length);
}

// Copies the result buffer into `out` (as much as fits) and returns the full length.
int64_t sheaf_native_take(uint8_t *out, size_t cap) {
    size_t n = g_len < cap ? g_len : cap;
    if (n > 0) memcpy(out, g_buf, n);
    return (int64_t)g_len;
}

// Startup errors only go to standard error here.
void sheaf_native_alert(const uint8_t *text, size_t len) {
    (void)text;
    (void)len;
}

// Only Windows moves Documents and Downloads out of the home folder.
int64_t sheaf_native_known_folder(int32_t which) {
    (void)which;
    return keep(NULL, 0);
}

// Runs the open panel as a sheet on the key window (a free-standing panel when there is none).
// Leaves the chosen paths, one per line, in the result buffer; 0 when cancelled.
int64_t sheaf_native_pick_files(int32_t multiple) {
    @autoreleasepool {
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        panel.canChooseFiles = YES;
        panel.canChooseDirectories = NO;
        panel.allowsMultipleSelection = multiple != 0;
        panel.resolvesAliases = YES;
        NSWindow *win = NSApp.keyWindow ?: NSApp.mainWindow;
        NSModalResponse r;
        if (win != nil && win.isVisible) {
            [panel beginSheetModalForWindow:win completionHandler:^(NSModalResponse resp) {
                [NSApp stopModalWithCode:resp];
            }];
            r = [NSApp runModalForWindow:panel];
        } else {
            r = [panel runModal];
        }
        if (r != NSModalResponseOK) return keep(NULL, 0);
        return keep_paths(panel.URLs);
    }
}

// Files copied in the Finder: their paths, one per line; 0 when the pasteboard holds none.
int64_t sheaf_native_pasteboard_files(void) {
    @autoreleasepool {
        NSPasteboard *pb = NSPasteboard.generalPasteboard;
        NSArray *urls = [pb readObjectsForClasses:@[ NSURL.class ]
                                          options:@{ NSPasteboardURLReadingFileURLsOnlyKey: @YES }];
        return keep_paths(urls ?: @[]);
    }
}

// A copied image (a screenshot, an image copied from a browser) as PNG bytes; 0 when the
// pasteboard holds text or no image, so text pastes keep working as before.
int64_t sheaf_native_pasteboard_image(void) {
    @autoreleasepool {
        NSPasteboard *pb = NSPasteboard.generalPasteboard;
        if ([pb availableTypeFromArray:@[ NSPasteboardTypeString ]] != nil) return keep(NULL, 0);
        NSData *png = [pb dataForType:NSPasteboardTypePNG];
        if (png.length > 0) return keep(png.bytes, png.length);
        NSData *tiff = [pb dataForType:NSPasteboardTypeTIFF];
        if (tiff.length == 0) return keep(NULL, 0);
        NSBitmapImageRep *rep = [NSBitmapImageRep imageRepWithData:tiff];
        NSData *out = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        return keep(out.bytes, out.length);
    }
}

// Decodes an image file's bytes into straight-alpha sRGB RGBA8 texels, scaled down (never up)
// so its width is at most `max_w` and its height at most `max_h` pixels, with EXIF orientation
// applied. Leaves the texels in the result buffer; sheaf_native_image_dims then gives the
// natural size (as a browser lays it out) and the texel size. Returns 0 when undecodable.
int64_t sheaf_native_decode_image(const uint8_t *data, size_t len, uint32_t max_w, uint32_t max_h) {
    @autoreleasepool {
        memset(g_dims, 0, sizeof g_dims);
        if (len == 0) return keep(NULL, 0);
        NSData *d = [NSData dataWithBytesNoCopy:(void *)data length:len freeWhenDone:NO];
        CGImageSourceRef src = CGImageSourceCreateWithData((__bridge CFDataRef)d, NULL);
        if (!src) return keep(NULL, 0);
        if (CGImageSourceGetCount(src) == 0) { CFRelease(src); return keep(NULL, 0); }
        NSDictionary *props = (__bridge_transfer NSDictionary *)CGImageSourceCopyPropertiesAtIndex(src, 0, NULL);
        double pw = [props[(__bridge NSString *)kCGImagePropertyPixelWidth] doubleValue];
        double ph = [props[(__bridge NSString *)kCGImagePropertyPixelHeight] doubleValue];
        int orient = [props[(__bridge NSString *)kCGImagePropertyOrientation] intValue];
        if (orient >= 5 && orient <= 8) { double t = pw; pw = ph; ph = t; }
        if (pw < 1 || ph < 1) { CFRelease(src); return keep(NULL, 0); }
        double scale = 1.0;
        if (max_w > 0 && pw > max_w) scale = max_w / pw;
        if (max_h > 0 && ph * scale > max_h) scale = max_h / ph;
        double longest = (pw > ph ? pw : ph) * scale;
        NSDictionary *opts = @{
            (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
            (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
            (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @((NSUInteger)(longest + 0.5)),
            (__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES,
        };
        CGImageRef img = CGImageSourceCreateThumbnailAtIndex(src, 0, (__bridge CFDictionaryRef)opts);
        CFRelease(src);
        if (!img) return keep(NULL, 0);
        size_t w = CGImageGetWidth(img), h = CGImageGetHeight(img);
        size_t bytes = w * h * 4;
        uint8_t *px = calloc(bytes, 1);
        if (!px) { CGImageRelease(img); return -1; }
        CGColorSpaceRef cs = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        CGContextRef ctx = CGBitmapContextCreate(px, w, h, 8, w * 4, cs,
            kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
        CGColorSpaceRelease(cs);
        if (!ctx) { free(px); CGImageRelease(img); return keep(NULL, 0); }
        CGContextSetInterpolationQuality(ctx, kCGInterpolationHigh);
        CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), img);
        CGContextRelease(ctx);
        CGImageRelease(img);
        // Core Graphics only draws premultiplied RGBA8; the renderer takes straight alpha.
        for (size_t i = 0; i < bytes; i += 4) {
            uint8_t a = px[i + 3];
            if (a != 0 && a != 255) {
                px[i] = (uint8_t)((px[i] * 255u + a / 2) / a);
                px[i + 1] = (uint8_t)((px[i + 1] * 255u + a / 2) / a);
                px[i + 2] = (uint8_t)((px[i + 2] * 255u + a / 2) / a);
            }
        }
        free(g_buf);
        g_buf = px;
        g_len = bytes;
        g_dims[0] = (uint32_t)(pw + 0.5);
        g_dims[1] = (uint32_t)(ph + 0.5);
        g_dims[2] = (uint32_t)w;
        g_dims[3] = (uint32_t)h;
        return (int64_t)bytes;
    }
}

// The last decoded image's natural width and height, then its texel width and height.
void sheaf_native_image_dims(uint32_t *out, size_t n) {
    for (size_t i = 0; i < n && i < 4; i++) out[i] = g_dims[i];
}
