// System NDK zlib only. No archive/file I/O or persistent original data.
#include "comic_inflate.h"
#include <zlib.h>
#include <mutex>
#include <unordered_set>
#include <new>
#include <cstdint>

namespace {
constexpr size_t CHUNK = 512 * 1024;
struct RawInflater {
    z_stream stream{};
    bool initialized = false;
    bool terminal = false;
    ~RawInflater() { if (initialized) inflateEnd(&stream); }
};
std::mutex sessionsLock;
std::unordered_set<RawInflater*> sessions;
napi_value Failure(napi_env env) {
    napi_throw_error(env, nullptr, "Comic raw inflate native operation failed");
    return nullptr;
}
void Finalize(napi_env, void* data, void*) {
    std::lock_guard<std::mutex> lock(sessionsLock);
    auto* session = static_cast<RawInflater*>(data);
    sessions.erase(session);
    delete session;
}
RawInflater* Lookup(napi_env env, napi_value value) {
    void* pointer = nullptr;
    if (napi_unwrap(env, value, &pointer) != napi_ok) return nullptr;
    auto* session = static_cast<RawInflater*>(pointer);
    return sessions.count(session) ? session : nullptr;
}
napi_value Create(napi_env env, napi_callback_info) {
    // Reserve after initialization, before attaching the object finalizer.
    auto* session = new(std::nothrow) RawInflater();
    if (!session) return Failure(env);
    if (inflateInit2(&session->stream, -MAX_WBITS) != Z_OK) { delete session; return Failure(env); }
    session->initialized = true;
    bool admitted = false;
    { std::lock_guard<std::mutex> lock(sessionsLock);
      if (sessions.size() < 32) { sessions.insert(session); admitted = true; } }
    if (!admitted) { delete session; return Failure(env); }
    napi_value object = nullptr;
    if (napi_create_object(env, &object) != napi_ok ||
        napi_wrap(env, object, session, Finalize, nullptr, nullptr) != napi_ok) {
        { std::lock_guard<std::mutex> lock(sessionsLock); sessions.erase(session); }
        delete session; return Failure(env);
    }
    return object;
}
bool SetNumber(napi_env env, napi_value object, const char* name, int32_t number) {
    napi_value value = nullptr;
    return napi_create_int32(env, number, &value) == napi_ok &&
        napi_set_named_property(env, object, name, value) == napi_ok;
}
napi_value Step(napi_env env, napi_callback_info info) {
    size_t argc = 4; napi_value args[4] = {};
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 4) return Failure(env);
    void* input = nullptr; size_t length = 0; bool finish = false;
    if (napi_get_arraybuffer_info(env, args[1], &input, &length) != napi_ok || length > CHUNK ||
        (length && !input) || napi_get_value_bool(env, args[3], &finish) != napi_ok) return Failure(env);
    void* output = nullptr; size_t capacity = 0; napi_value result = nullptr;
    if (napi_get_arraybuffer_info(env, args[2], &output, &capacity) != napi_ok || !output || capacity != CHUNK || input == output ||
        napi_create_object(env, &result) != napi_ok) return Failure(env);
    int status = Z_STREAM_ERROR; int32_t consumed = 0, produced = 0;
    bool valid = false;
    { std::lock_guard<std::mutex> lock(sessionsLock);
    auto* session = Lookup(env, args[0]);
    if (session && session->initialized && !session->terminal) {
    valid = true;
    auto& stream = session->stream;
    uint8_t empty = 0;
    stream.next_in = static_cast<Bytef*>(length ? input : &empty);
    stream.avail_in = static_cast<uInt>(length);
    stream.next_out = static_cast<Bytef*>(output);
    stream.avail_out = CHUNK;
    status = inflate(&stream, finish ? Z_FINISH : Z_NO_FLUSH);
    consumed = static_cast<int32_t>(length - stream.avail_in);
    produced = static_cast<int32_t>(CHUNK - stream.avail_out);
    // No pointers to ArkTS-owned memory survive the synchronous call.
    stream.next_in = nullptr; stream.next_out = nullptr;
    stream.avail_in = 0; stream.avail_out = 0;
    if (status == Z_STREAM_END || (status != Z_OK && status != Z_BUF_ERROR)) session->terminal = true;
    } }
    if (!valid) return Failure(env);
    if (!SetNumber(env, result, "status", status) || !SetNumber(env, result, "consumed", consumed) ||
        !SetNumber(env, result, "produced", produced)) return Failure(env);
    return result;
}
napi_value Close(napi_env env, napi_callback_info info) {
    size_t argc = 1; napi_value args[1] = {};
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 1) return Failure(env);
    { std::lock_guard<std::mutex> lock(sessionsLock);
    auto* session = Lookup(env, args[0]);
    if (session && session->initialized) {
        inflateEnd(&session->stream); session->initialized = false;
        // Keep wrapper-owned allocation until its finalizer, but release budget immediately.
        sessions.erase(session);
    } }
    napi_value result = nullptr; napi_get_undefined(env, &result); return result;
}
}
void DefineComicInflateExports(napi_env env, napi_value exports) {
    napi_property_descriptor properties[] = {
        {"comicRawInflateCreate",nullptr,Create,nullptr,nullptr,nullptr,napi_default,nullptr},
        {"comicRawInflateStep",nullptr,Step,nullptr,nullptr,nullptr,napi_default,nullptr},
        {"comicRawInflateClose",nullptr,Close,nullptr,nullptr,nullptr,napi_default,nullptr}
    };
    napi_define_properties(env, exports, sizeof(properties)/sizeof(properties[0]), properties);
}
