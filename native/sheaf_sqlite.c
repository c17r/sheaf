// Thin C shim between Blood and the system SQLite library.
//
// Blood passes strings and blobs as (pointer, length) pairs and receives
// handles as plain 64-bit integers, so no raw pointers cross into Blood code.
// Every function returns a SQLite result code unless documented otherwise.

#ifdef _WIN32
// The SQLite that ships with Windows 10 and later; its header is in the Windows SDK.
#include <winsqlite/winsqlite3.h>
#else
#include <sqlite3.h>
#endif
#include <stdint.h>
#include <string.h>

static sqlite3 *as_db(uint64_t h) { return (sqlite3 *)(uintptr_t)h; }
static sqlite3_stmt *as_stmt(uint64_t h) { return (sqlite3_stmt *)(uintptr_t)h; }

int32_t sheaf_sql_open(const uint8_t *path, size_t path_len, uint64_t *out_db) {
    char buf[4096];
    if (path_len >= sizeof(buf)) return SQLITE_CANTOPEN;
    memcpy(buf, path, path_len);
    buf[path_len] = 0;
    sqlite3 *db = NULL;
    int rc = sqlite3_open_v2(buf, &db,
        SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, NULL);
    if (rc != SQLITE_OK) {
        // Keep the handle so the caller can read the message, then close it.
        *out_db = (uint64_t)(uintptr_t)db;
        return rc;
    }
    sqlite3_busy_timeout(db, 5000);
    sqlite3_extended_result_codes(db, 0);
    *out_db = (uint64_t)(uintptr_t)db;
    return SQLITE_OK;
}

int32_t sheaf_sql_close(uint64_t db) {
    if (db == 0) return SQLITE_OK;
    return sqlite3_close_v2(as_db(db));
}

// Copies the last error message into `out` and returns its full length.
int64_t sheaf_sql_errmsg(uint64_t db, uint8_t *out, size_t cap) {
    const char *msg = db ? sqlite3_errmsg(as_db(db)) : "out of memory";
    size_t n = strlen(msg);
    size_t k = n < cap ? n : cap;
    if (k > 0) memcpy(out, msg, k);
    return (int64_t)n;
}

int32_t sheaf_sql_exec(uint64_t db, const uint8_t *sql, size_t len) {
    // sqlite3_exec needs a NUL-terminated script: run it statement by statement instead.
    const char *tail = (const char *)sql;
    const char *end = (const char *)sql + len;
    while (tail < end) {
        sqlite3_stmt *st = NULL;
        const char *next = NULL;
        int rc = sqlite3_prepare_v2(as_db(db), tail, (int)(end - tail), &st, &next);
        if (rc != SQLITE_OK) return rc;
        if (st == NULL) break; // only whitespace or comments remain
        do { rc = sqlite3_step(st); } while (rc == SQLITE_ROW);
        sqlite3_finalize(st);
        if (rc != SQLITE_DONE) return rc;
        tail = next;
    }
    return SQLITE_OK;
}

int32_t sheaf_sql_prepare(uint64_t db, const uint8_t *sql, size_t len, uint64_t *out_stmt) {
    sqlite3_stmt *st = NULL;
    int rc = sqlite3_prepare_v2(as_db(db), (const char *)sql, (int)len, &st, NULL);
    *out_stmt = (uint64_t)(uintptr_t)st;
    return rc;
}

int32_t sheaf_sql_finalize(uint64_t st) { return sqlite3_finalize(as_stmt(st)); }

int32_t sheaf_sql_bind_null(uint64_t st, int32_t idx) {
    return sqlite3_bind_null(as_stmt(st), idx);
}

int32_t sheaf_sql_bind_int(uint64_t st, int32_t idx, int64_t v) {
    return sqlite3_bind_int64(as_stmt(st), idx, v);
}

int32_t sheaf_sql_bind_real(uint64_t st, int32_t idx, double v) {
    return sqlite3_bind_double(as_stmt(st), idx, v);
}

int32_t sheaf_sql_bind_text(uint64_t st, int32_t idx, const uint8_t *s, size_t len) {
    return sqlite3_bind_text64(as_stmt(st), idx, len ? (const char *)s : "", len,
        SQLITE_TRANSIENT, SQLITE_UTF8);
}

int32_t sheaf_sql_bind_blob(uint64_t st, int32_t idx, const uint8_t *s, size_t len) {
    static const uint8_t empty = 0;
    return sqlite3_bind_blob64(as_stmt(st), idx, len ? (const void *)s : (const void *)&empty,
        len, SQLITE_TRANSIENT);
}

// SQLITE_ROW (100), SQLITE_DONE (101) or an error code.
int32_t sheaf_sql_step(uint64_t st) { return sqlite3_step(as_stmt(st)); }

int32_t sheaf_sql_column_count(uint64_t st) { return sqlite3_column_count(as_stmt(st)); }

// SQLITE_INTEGER 1, SQLITE_FLOAT 2, SQLITE_TEXT 3, SQLITE_BLOB 4, SQLITE_NULL 5.
int32_t sheaf_sql_column_type(uint64_t st, int32_t i) {
    return sqlite3_column_type(as_stmt(st), i);
}

int64_t sheaf_sql_column_int(uint64_t st, int32_t i) {
    return sqlite3_column_int64(as_stmt(st), i);
}

double sheaf_sql_column_real(uint64_t st, int32_t i) {
    return sqlite3_column_double(as_stmt(st), i);
}

// Byte length of a TEXT or BLOB column.
int64_t sheaf_sql_column_len(uint64_t st, int32_t i) {
    sqlite3_stmt *s = as_stmt(st);
    if (sqlite3_column_type(s, i) == SQLITE_BLOB) {
        (void)sqlite3_column_blob(s, i);
    } else {
        (void)sqlite3_column_text(s, i);
    }
    return sqlite3_column_bytes(s, i);
}

// Copies up to `cap` bytes of a TEXT or BLOB column and returns the full length.
int64_t sheaf_sql_column_copy(uint64_t st, int32_t i, uint8_t *out, size_t cap) {
    sqlite3_stmt *s = as_stmt(st);
    const void *p;
    if (sqlite3_column_type(s, i) == SQLITE_BLOB) {
        p = sqlite3_column_blob(s, i);
    } else {
        p = sqlite3_column_text(s, i);
    }
    int64_t n = sqlite3_column_bytes(s, i);
    size_t k = (size_t)n < cap ? (size_t)n : cap;
    if (p && k > 0) memcpy(out, p, k);
    return n;
}

int64_t sheaf_sql_changes(uint64_t db) { return sqlite3_changes64(as_db(db)); }
