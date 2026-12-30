// Stand-ins for native/sheaf_mac.m on platforms without a port yet: no open panel, an empty
// pasteboard and no image decoding, so attaching reports that it is unavailable.

#include <stddef.h>
#include <stdint.h>

int64_t sheaf_native_take(uint8_t *out, size_t cap) { (void)out; (void)cap; return 0; }
void sheaf_native_alert(const uint8_t *text, size_t len) { (void)text; (void)len; }
int64_t sheaf_native_known_folder(int32_t which) { (void)which; return 0; }
int64_t sheaf_native_pick_files(int32_t multiple) { (void)multiple; return -2; }
int64_t sheaf_native_pasteboard_files(void) { return 0; }
int64_t sheaf_native_pasteboard_image(void) { return 0; }
int64_t sheaf_native_decode_image(const uint8_t *data, size_t len, uint32_t max_w, uint32_t max_h) {
    (void)data; (void)len; (void)max_w; (void)max_h;
    return 0;
}
void sheaf_native_image_dims(uint32_t *out, size_t n) {
    for (size_t i = 0; i < n; i++) out[i] = 0;
}
