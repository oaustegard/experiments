//! A concert seat drop in Rust, compiled once to WebAssembly and run twice: as the browser's ViewModel on the main
//! thread (`vm_*`), and as the stand-in server in a Web Worker (`srv_*`). Both instances run the same `offer` and
//! `transition` (rule.rs), so the buttons the page shows and the check the server makes come from one function.
//!
//! The ABI is plain C exports with no wasm-bindgen. Strings go in through `alloc`; every call that answers writes
//! into one output buffer that JS reads with `out_ptr` and the returned length. The map is the exception to
//! "JSON out": per-seat state sits in WASM memory as byte arrays (`vm_ptr`, `vm_len`) that the canvas reads in
//! place, so a frame costs no serialization at all.

pub mod client;
pub mod rule;
pub mod server;
pub mod venue;

use client::Client;
use rule::*;
use server::Server;
use std::cell::RefCell;

thread_local! {
    static CLIENT: RefCell<Option<Client>> = const { RefCell::new(None) };
    static SERVER: RefCell<Option<Server>> = const { RefCell::new(None) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn emit_bytes(b: Vec<u8>) -> u32 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        *o = b;
        o.len() as u32
    })
}

fn emit(s: String) -> u32 {
    emit_bytes(s.into_bytes())
}

unsafe fn input<'a>(p: *const u8, len: usize) -> &'a str {
    if len == 0 {
        return "";
    }
    std::str::from_utf8(std::slice::from_raw_parts(p, len)).unwrap_or("")
}

unsafe fn input_bytes<'a>(p: *const u8, len: usize) -> &'a [u8] {
    if len == 0 {
        return &[];
    }
    std::slice::from_raw_parts(p, len)
}

fn with_client<R: Default>(f: impl FnOnce(&mut Client) -> R) -> R {
    CLIENT.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

fn with_server<R: Default>(f: impl FnOnce(&mut Server) -> R) -> R {
    SERVER.with(|c| c.borrow_mut().as_mut().map(f).unwrap_or_default())
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `p` and `len` must come from one `alloc` call.
#[no_mangle]
pub unsafe extern "C" fn dealloc(p: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(p, 0, len));
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

// ---------------------------------------------------------------- the browser's ViewModel

/// Builds the arena and an empty replica of the ledger. Returns the seat count.
#[no_mangle]
pub extern "C" fn vm_init() -> u32 {
    let c = Client::new();
    let n = c.v.n as u32;
    CLIENT.with(|slot| *slot.borrow_mut() = Some(c));
    n
}

#[no_mangle]
pub extern "C" fn vm_reset() {
    with_client(|c| c.reset());
}

/// The arena's static description as JSON: bounds, stage, section labels with their centres.
#[no_mangle]
pub extern "C" fn vm_layout() -> u32 {
    emit(with_client(|c| c.layout()))
}

/// Address of one per-seat array in WASM memory. 0 state byte, 1 heat byte, 2 x (f32), 3 y (f32), 4 tier (u8),
/// 5 price (u16). The pointers stay valid for the life of the model; the views must be re-made after memory grows.
#[no_mangle]
pub extern "C" fn vm_ptr(kind: u32) -> *const u8 {
    CLIENT.with(|c| match c.borrow().as_ref() {
        Some(c) => match kind {
            0 => c.state.as_ptr(),
            1 => c.heat.as_ptr(),
            2 => c.v.x.as_ptr() as *const u8,
            3 => c.v.y.as_ptr() as *const u8,
            4 => c.v.tier.as_ptr(),
            5 => c.v.price.as_ptr() as *const u8,
            _ => std::ptr::null(),
        },
        None => std::ptr::null(),
    })
}

#[no_mangle]
pub extern "C" fn vm_len() -> u32 {
    with_client(|c| c.v.n as u32)
}

/// # Safety
/// `p..p+len` must be a live allocation holding UTF-8.
#[no_mangle]
pub unsafe extern "C" fn vm_set_text(p: *const u8, len: usize) {
    let s = input(p, len).to_string();
    with_client(|c| c.set_text(&s));
}

#[no_mangle]
pub extern "C" fn vm_set_max_price(p: u32) {
    with_client(|c| c.set_max_price(p));
}

#[no_mangle]
pub extern "C" fn vm_set_aisle(on: i32) {
    with_client(|c| c.set_aisle(on != 0));
}

#[no_mangle]
pub extern "C" fn vm_set_access_only(on: i32) {
    with_client(|c| c.set_access_only(on != 0));
}

#[no_mangle]
pub extern "C" fn vm_set_n(n: u32) {
    with_client(|c| c.set_n(n.min(255) as u8));
}

#[no_mangle]
pub extern "C" fn vm_set_group(fan: i32, access: i32) {
    with_client(|c| c.set_group(fan != 0, access != 0));
}

#[no_mangle]
pub extern "C" fn vm_set_now(ms: u32) {
    with_client(|c| c.set_now(ms));
}

#[no_mangle]
pub extern "C" fn vm_select(id: i32) {
    with_client(|c| c.select(id as i64));
}

/// The seat nearest a world point within `r`, or -1.
#[no_mangle]
pub extern "C" fn vm_pick(x: f32, y: f32, r: f32) -> i32 {
    with_client(|c| c.v.pick(x, y, r).map(|i| i as i32).unwrap_or(-1))
}

/// Recomputes the state bytes if a filter, the ledger or the clock changed. Returns 1 when it did.
#[no_mangle]
pub extern "C" fn vm_refresh() -> i32 {
    with_client(|c| c.refresh() as i32)
}

#[no_mangle]
pub extern "C" fn vm_tick(dt_ms: u32) {
    with_client(|c| c.tick(dt_ms));
}

/// JSON of everything the panels show.
#[no_mangle]
pub extern "C" fn vm_snapshot() -> u32 {
    emit(with_client(|c| c.snapshot()))
}

/// JSON of one seat and its offers (the hover tooltip). 0 for no such seat.
#[no_mangle]
pub extern "C" fn vm_inspect(id: i32) -> u32 {
    let s = with_client(|c| u32::try_from(id).ok().and_then(|i| c.inspect(i)).map(|v| serde_json::to_string(&v).unwrap_or_default()));
    match s {
        Some(s) => emit(s),
        None => 0,
    }
}

/// # Safety
/// `p..p+len` must be a live allocation of 16-byte records.
#[no_mangle]
pub unsafe extern "C" fn vm_apply_deltas(p: *const u8, len: usize) -> u32 {
    let b = input_bytes(p, len);
    with_client(|c| c.apply_deltas(b))
}

/// # Safety
/// As `vm_set_text`.
#[no_mangle]
pub unsafe extern "C" fn vm_apply_reply(p: *const u8, len: usize) -> i32 {
    let s = input(p, len).to_string();
    with_client(|c| c.apply_reply(&s))
}

/// # Safety
/// As `vm_set_text`.
#[no_mangle]
pub unsafe extern "C" fn vm_apply_server(p: *const u8, len: usize) -> i32 {
    let s = input(p, len).to_string();
    with_client(|c| c.apply_server(&s) as i32)
}

/// The command JSON for taking `seat` (N from the filter), or 0 when the rule does not offer it.
#[no_mangle]
pub extern "C" fn vm_take(seat: u32) -> u32 {
    match with_client(|c| c.take(seat)) {
        Some(s) => emit(s),
        None => 0,
    }
}

#[no_mangle]
pub extern "C" fn vm_release(seat: u32) -> u32 {
    match with_client(|c| c.release(seat)) {
        Some(s) => emit(s),
        None => 0,
    }
}

#[no_mangle]
pub extern "C" fn vm_buy() -> u32 {
    match with_client(|c| c.buy()) {
        Some(s) => emit(s),
        None => 0,
    }
}

/// The best lit seat open to this buyer, or -1.
#[no_mangle]
pub extern "C" fn vm_best() -> i32 {
    with_client(|c| c.best().map(|i| i as i32).unwrap_or(-1))
}

// ---------------------------------------------------------------- the stand-in server

#[no_mangle]
pub extern "C" fn srv_init(seed_lo: u32, seed_hi: u32) -> u32 {
    let seed = (seed_hi as u64) << 32 | seed_lo as u64;
    let s = Server::new(seed);
    let n = s.v.n as u32;
    SERVER.with(|slot| *slot.borrow_mut() = Some(s));
    n
}

#[no_mangle]
pub extern "C" fn srv_reset(seed_lo: u32, seed_hi: u32) {
    let seed = (seed_hi as u64) << 32 | seed_lo as u64;
    with_server(|s| s.reset(seed));
}

/// Pace of the crowd, as a multiple of the default.
#[no_mangle]
pub extern "C" fn srv_set_scale(k: f32) {
    with_server(|s| s.scale = k.clamp(0.0, 20.0));
}

/// The user's account on the server: presale group and access code.
#[no_mangle]
pub extern "C" fn srv_set_user(fan: i32, access: i32) {
    with_server(|s| {
        s.user.group = if fan != 0 { Group::Fan } else { Group::Public };
        s.user.access = access != 0;
    });
}

/// Runs the crowd for `dt` ms and returns the length of the delta records now in the output buffer.
#[no_mangle]
pub extern "C" fn srv_tick(dt_ms: u32) -> u32 {
    let d = with_server(|s| {
        s.tick(dt_ms);
        s.drain_deltas()
    });
    emit_bytes(d)
}

#[no_mangle]
pub extern "C" fn srv_book() -> u32 {
    let b = with_server(|s| s.book());
    emit_bytes(b)
}

#[no_mangle]
pub extern "C" fn srv_stats() -> u32 {
    emit(with_server(|s| s.stats_json()))
}

/// # Safety
/// As `vm_set_text`.
#[no_mangle]
pub unsafe extern "C" fn srv_handle(p: *const u8, len: usize) -> u32 {
    let json = input(p, len).to_string();
    emit(with_server(|s| s.handle(&json)))
}

/// A bot grabs this seat now. Returns 1 when it got it.
#[no_mangle]
pub extern "C" fn srv_snipe(seat: u32) -> i32 {
    with_server(|s| s.snipe(seat) as i32)
}

#[no_mangle]
pub extern "C" fn srv_bench(n: u32) -> u32 {
    with_server(|s| s.bench(n))
}
