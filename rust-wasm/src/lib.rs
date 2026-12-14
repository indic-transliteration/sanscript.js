//! Thin extern "C" WASM boundary over the `sanscript` Rust crate.
//!
//! Zero external dependencies (`serde` / `wasm-bindgen` avoided so the
//! compiled `.wasm` stays small and builds anywhere `wasm32-unknown-unknown`
//! is available).

use std::slice;
use std::str;

use sanscript::{
    all_schemes, detect as core_detect, dev_vowel_to_mark,
    transliterate_named_with_options, transliterate_with_options, SchemeDef,
    TransliterateOptions,
};

const FLAG_SYNCOPE: u32 = 1 << 0;
const FLAG_SKIP_SGML: u32 = 1 << 1;

fn alloc_raw(len: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(len + 8);
    v.resize(len + 8, 0);
    let cap = v.capacity();
    v[..8].copy_from_slice(&(cap as u64).to_le_bytes()[..8]);
    let ptr = v.as_mut_ptr();
    std::mem::forget(v);
    unsafe { ptr.add(8) }
}

fn return_bytes(bytes: &[u8], out_len: *mut usize) -> *mut u8 {
    let data = alloc_raw(bytes.len());
    unsafe {
        if !bytes.is_empty() {
            slice::from_raw_parts_mut(data, bytes.len()).copy_from_slice(bytes);
        }
        *out_len = bytes.len();
    }
    data
}

#[no_mangle]
pub extern "C" fn sanscript_alloc(len: usize) -> *mut u8 {
    alloc_raw(len)
}

#[no_mangle]
pub extern "C" fn sanscript_dealloc(ptr: *mut u8) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        let base = ptr.sub(8);
        let header = slice::from_raw_parts(base, 8);
        let mut cap_bytes = [0u8; 8];
        cap_bytes.copy_from_slice(header);
        let cap = u64::from_le_bytes(cap_bytes) as usize;
        drop(Vec::from_raw_parts(base, cap, cap));
    }
}

unsafe fn read_str<'a>(ptr: *const u8, len: usize) -> &'a str {
    if len == 0 {
        return "";
    }
    str::from_utf8_unchecked(slice::from_raw_parts(ptr, len))
}

fn json_escape(s: &str, out: &mut String) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                out.push_str(&format!("\\u{:04x}", c as u32));
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// Serialize all compiled-in schemes + `devanagariVowelToMarks` as a
/// single JSON object once at startup so JS can populate `Sanscript.schemes`.
#[no_mangle]
pub extern "C" fn sanscript_init_json(out_len: *mut usize) -> *mut u8 {
    let mut out = String::with_capacity(140_000);
    out.push_str("{\"schemes\":{");
    for (si, s) in all_schemes().iter().enumerate() {
        if si > 0 {
            out.push(',');
        }
        json_escape(&s.name, &mut out);
        out.push_str(":{\"isRomanScheme\":");
        out.push_str(if s.is_roman { "true" } else { "false" });
        for (gname, pairs) in s.groups() {
            if gname == "shortcuts" {
                continue;
            }
            out.push(',');
            json_escape(gname, &mut out);
            out.push(':');
            out.push('{');
            for (pi, (k, v)) in pairs.iter().enumerate() {
                if pi > 0 {
                    out.push(',');
                }
                json_escape(k, &mut out);
                out.push(':');
                json_escape(v, &mut out);
            }
            out.push('}');
        }
        if !s.alternates.is_empty() {
            out.push_str(",\"alternates\":{");
            for (ai, (k, vs)) in s.alternates.iter().enumerate() {
                if ai > 0 {
                    out.push(',');
                }
                json_escape(k, &mut out);
                out.push_str(":[");
                for (vi, v) in vs.iter().enumerate() {
                    if vi > 0 {
                        out.push(',');
                    }
                    json_escape(v, &mut out);
                }
                out.push(']');
            }
            out.push('}');
        }
        if !s.accented_vowel_alternates.is_empty() {
            out.push_str(",\"accented_vowel_alternates\":{");
            for (ai, (k, vs)) in s.accented_vowel_alternates.iter().enumerate() {
                if ai > 0 {
                    out.push(',');
                }
                json_escape(k, &mut out);
                out.push_str(":[");
                for (vi, v) in vs.iter().enumerate() {
                    if vi > 0 {
                        out.push(',');
                    }
                    json_escape(v, &mut out);
                }
                out.push(']');
            }
            out.push('}');
        }
        if !s.shortcuts.is_empty() {
            out.push_str(",\"shortcuts\":{");
            for (ki, (k, vs)) in s.shortcuts.iter().enumerate() {
                if ki > 0 {
                    out.push(',');
                }
                json_escape(k, &mut out);
                out.push(':');
                if vs.len() == 1 {
                    json_escape(&vs[0], &mut out);
                } else {
                    out.push('[');
                    for (vi, v) in vs.iter().enumerate() {
                        if vi > 0 {
                            out.push(',');
                        }
                        json_escape(v, &mut out);
                    }
                    out.push(']');
                }
            }
            out.push('}');
        }
        out.push('}');
    }
    out.push_str("},\"devanagariVowelToMarks\":{");
    for (i, &(k, v)) in dev_vowel_to_mark().iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        json_escape(k, &mut out);
        out.push(':');
        json_escape(v, &mut out);
    }
    out.push_str("}}");
    return_bytes(out.as_bytes(), out_len)
}

#[no_mangle]
pub extern "C" fn sanscript_detect(
    text_ptr: *const u8,
    text_len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    let text = unsafe { read_str(text_ptr, text_len) };
    let det = core_detect::detect(text);
    let label = match det {
        core_detect::DetectedScheme::Bengali => "Bengali",
        core_detect::DetectedScheme::Devanagari => "Devanagari",
        core_detect::DetectedScheme::Gujarati => "Gujarati",
        core_detect::DetectedScheme::Gurmukhi => "Gurmukhi",
        core_detect::DetectedScheme::Kannada => "Kannada",
        core_detect::DetectedScheme::Malayalam => "Malayalam",
        core_detect::DetectedScheme::Oriya => "Oriya",
        core_detect::DetectedScheme::Tamil => "Tamil",
        core_detect::DetectedScheme::Telugu => "Telugu",
        core_detect::DetectedScheme::Hk => "HK",
        core_detect::DetectedScheme::Iast => "IAST",
        core_detect::DetectedScheme::Itrans => "ITRANS",
        core_detect::DetectedScheme::KolkataV2 => "Kolkata",
        core_detect::DetectedScheme::Slp1 => "SLP1",
        core_detect::DetectedScheme::Velthuis => "Velthuis",
    };
    return_bytes(label.as_bytes(), out_len)
}

#[no_mangle]
pub extern "C" fn sanscript_transliterate(
    text_ptr: *const u8,
    text_len: usize,
    from_ptr: *const u8,
    from_len: usize,
    to_ptr: *const u8,
    to_len: usize,
    flags: u32,
    out_len: *mut usize,
) -> *mut u8 {
    let text = unsafe { read_str(text_ptr, text_len) };
    let from = unsafe { read_str(from_ptr, from_len) };
    let to = unsafe { read_str(to_ptr, to_len) };
    let opts = TransliterateOptions {
        syncope: (flags & FLAG_SYNCOPE) != 0,
        skip_sgml: (flags & FLAG_SKIP_SGML) != 0,
        js_compat: true,
        ..Default::default()
    };
    let result =
        transliterate_named_with_options(text, from, to, &opts).unwrap_or_default();
    return_bytes(result.as_bytes(), out_len)
}

/// Binary reader for custom-scheme payload emitted by the JS wrapper:
/// u8 is_roman, u16 name_len + name, u16 n_groups + [u16 gname_len + gname, u16 n_pairs + [u16 k_len + k, u16 v_len + v]],
/// u16 n_alts + [u16 k_len + k, u16 n_vs + [u16 v_len + v]], same for accented, same for shortcuts.
struct Reader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn u8(&mut self) -> u8 {
        let v = self.buf[self.pos];
        self.pos += 1;
        v
    }
    fn u16(&mut self) -> usize {
        let lo = self.buf[self.pos] as usize;
        let hi = self.buf[self.pos + 1] as usize;
        self.pos += 2;
        lo | (hi << 8)
    }
    fn str(&mut self) -> String {
        let n = self.u16();
        let s = unsafe { str::from_utf8_unchecked(&self.buf[self.pos..self.pos + n]) };
        self.pos += n;
        s.to_string()
    }
    fn str_list_map(&mut self) -> Vec<(String, Vec<String>)> {
        let n = self.u16();
        let mut out = Vec::with_capacity(n);
        for _ in 0..n {
            let k = self.str();
            let nv = self.u16();
            let mut vs = Vec::with_capacity(nv);
            for _ in 0..nv {
                vs.push(self.str());
            }
            out.push((k, vs));
        }
        out
    }
    fn scheme(&mut self) -> SchemeDef {
        let is_roman = self.u8() != 0;
        let name = self.str();
        let mut def = SchemeDef::new(name, is_roman);
        let ng = self.u16();
        for _ in 0..ng {
            let gname = self.str();
            let np = self.u16();
            let mut pairs = Vec::with_capacity(np);
            for _ in 0..np {
                let k = self.str();
                let v = self.str();
                pairs.push((k, v));
            }
            def.groups.push((gname, pairs));
        }
        def.alternates = self.str_list_map();
        def.accented_vowel_alternates = self.str_list_map();
        def.shortcuts = self.str_list_map();
        def
    }
}

#[no_mangle]
pub extern "C" fn sanscript_transliterate_custom(
    text_ptr: *const u8,
    text_len: usize,
    blob_ptr: *const u8,
    blob_len: usize,
    flags: u32,
    out_len: *mut usize,
) -> *mut u8 {
    let text = unsafe { read_str(text_ptr, text_len) };
    let blob = unsafe { slice::from_raw_parts(blob_ptr, blob_len) };
    let mut r = Reader { buf: blob, pos: 0 };
    let from_def = r.scheme();
    let to_def = r.scheme();
    let opts = TransliterateOptions {
        syncope: (flags & FLAG_SYNCOPE) != 0,
        skip_sgml: (flags & FLAG_SKIP_SGML) != 0,
        js_compat: true,
        ..Default::default()
    };
    let result = transliterate_with_options(text, &from_def, &to_def, &opts);
    return_bytes(result.as_bytes(), out_len)
}
