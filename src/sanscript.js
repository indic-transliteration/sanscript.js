/**
 * Sanscript
 *
 * Thin JS wrapper around the Rust `sanscript` WebAssembly module.
 *
 * License: MIT
 */

/* global SANSCRIPT_WASM_BASE64 */

function exportSanscriptSingleton (global, wasmBase64) {
    "use strict";

    const decodeBase64 = function (b64) {
        if (typeof Buffer !== "undefined") {
            return new Uint8Array(Buffer.from(b64, "base64"));
        }
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            out[i] = bin.charCodeAt(i);
        }
        return out;
    };

    const wasmBytes = decodeBase64(wasmBase64);
    const wasmMod = new WebAssembly.Module(wasmBytes);
    const wasmInst = new WebAssembly.Instance(wasmMod, {});
    const ex = wasmInst.exports;
    const mem = ex.memory;

    let TextEncoderCtor = typeof TextEncoder !== "undefined" ? TextEncoder : null;
    let TextDecoderCtor = typeof TextDecoder !== "undefined" ? TextDecoder : null;
    if ((!TextEncoderCtor || !TextDecoderCtor) && typeof require === "function") {
        const util = require("util");
        TextEncoderCtor = TextEncoderCtor || util.TextEncoder;
        TextDecoderCtor = TextDecoderCtor || util.TextDecoder;
    }
    const enc = new TextEncoderCtor();
    const dec = new TextDecoderCtor("utf-8");

    const nameCache = new Map();
    let scratchPtr = 0;
    let scratchCap = 0;
    const outLenPtr = ex.sanscript_alloc(8);

    const readOut = function (ptr) {
        const len = new DataView(mem.buffer).getUint32(outLenPtr, true);
        const text = dec.decode(new Uint8Array(mem.buffer, ptr, len));
        ex.sanscript_dealloc(ptr);
        return text;
    };

    const namePtr = function (name) {
        let hit = nameCache.get(name);
        if (!hit) {
            const bytes = enc.encode(name);
            const ptr = ex.sanscript_alloc(bytes.length);
            new Uint8Array(mem.buffer).set(bytes, ptr);
            hit = { ptr : ptr, len : bytes.length };
            nameCache.set(name, hit);
        }
        return hit;
    };

    const scratchFor = function (len) {
        if (len > scratchCap) {
            if (scratchPtr) {
                ex.sanscript_dealloc(scratchPtr);
            }
            scratchPtr = ex.sanscript_alloc(len);
            scratchCap = len;
        }
        return scratchPtr;
    };

    const initPtr = ex.sanscript_init_json(outLenPtr);
    const initData = JSON.parse(readOut(initPtr));
    const devanagariVowelToMarks = initData.devanagariVowelToMarks;

    const builtinNames = new Set(Object.keys(initData.schemes));
    const customSchemes = new Set();

    const wrapScheme = function (name, obj) {
        const handler = {
            set : function (target, prop, val) {
                customSchemes.add(name);
                target[prop] = val;
                return true;
            },
            deleteProperty : function (target, prop) {
                customSchemes.add(name);
                delete target[prop];
                return true;
            },
        };
        const wrapped = {};
        for (const [k, v] of Object.entries(obj)) {
            if (v && typeof v === "object" && !Array.isArray(v)) {
                wrapped[k] = new Proxy(v, handler);
            } else {
                wrapped[k] = v;
            }
        }
        return new Proxy(wrapped, handler);
    };

    const schemes = {};
    for (const [name, obj] of Object.entries(initData.schemes)) {
        schemes[name] = wrapScheme(name, obj);
    }

    const Sanscript = {};
    Sanscript.defaults = {
        "skip_sgml"            : false,
        "syncope"              : false,
        "preferred_alternates" : {},
    };
    Sanscript.schemes = schemes;

    Sanscript.detect = function (text) {
        const tb = enc.encode(text);
        const tp = scratchFor(tb.length);
        new Uint8Array(mem.buffer).set(tb, tp);
        const rp = ex.sanscript_detect(tp, tb.length, outLenPtr);
        return readOut(rp);
    };

    Sanscript.addBrahmicScheme = function (name, scheme) {
        scheme.isRomanScheme = false;
        Sanscript.schemes[name] = scheme;
        customSchemes.add(name);
    };

    Sanscript.addRomanScheme = function (name, scheme) {
        if (!("vowel_marks" in scheme)) {
            scheme.vowel_marks = {};
            for (const [key, value] of Object.entries(scheme.vowels)) {
                if (key !== "अ") {
                    scheme.vowel_marks[devanagariVowelToMarks[key]] = value;
                }
            }
        }
        scheme.isRomanScheme = true;
        Sanscript.schemes[name] = scheme;
        customSchemes.add(name);
    };

    const encodeCustomPair = function (fromName, fromScheme, toName, toScheme) {
        const parts = [];
        const pushU8 = (n) => parts.push(Uint8Array.of(n & 0xff));
        const pushU16 = (n) => parts.push(Uint8Array.of(n & 0xff, (n >> 8) & 0xff));
        const pushStr = (s) => {
            const b = enc.encode(String(s));
            pushU16(b.length);
            parts.push(b);
        };
        const pushStrListMap = (obj) => {
            const entries = obj ? Object.entries(obj) : [];
            pushU16(entries.length);
            for (const [k, vs] of entries) {
                pushStr(k);
                const arr = Array.isArray(vs) ? vs : [vs];
                pushU16(arr.length);
                for (const v of arr) {
                    pushStr(v);
                }
            }
        };
        const pushScheme = (sname, sc) => {
            pushU8(sc.isRomanScheme ? 1 : 0);
            pushStr(sname);
            const skip = new Set(["alternates", "accented_vowel_alternates", "isRomanScheme", "shortcuts"]);
            const groups = Object.entries(sc).filter(([g, v]) => !skip.has(g) && v && typeof v === "object" && !Array.isArray(v));
            pushU16(groups.length);
            for (const [gname, tbl] of groups) {
                pushStr(gname);
                const pairs = Object.entries(tbl);
                pushU16(pairs.length);
                for (const [k, v] of pairs) {
                    pushStr(k);
                    pushStr(v);
                }
            }
            pushStrListMap(sc.alternates);
            pushStrListMap(sc.accented_vowel_alternates);
            pushStrListMap(sc.shortcuts);
        };
        pushScheme(fromName, fromScheme);
        pushScheme(toName, toScheme);
        let total = 0;
        for (const p of parts) {
            total += p.length;
        }
        const out = new Uint8Array(total);
        let off = 0;
        for (const p of parts) {
            out.set(p, off);
            off += p.length;
        }
        return out;
    };

    Sanscript.t = function (data, from, to, options) {
        if (!from) {
            from = Sanscript.detect(data).toLowerCase();
        }
        const opts = options || {};
        const defaults = Sanscript.defaults;
        const optSyncope = "syncope" in opts ? opts.syncope : defaults.syncope;
        const optSkipSGML = "skip_sgml" in opts ? opts.skip_sgml : defaults.skip_sgml;
        const optPreferred = "preferred_alternates" in opts ? opts.preferred_alternates : defaults.preferred_alternates;
        const flags = (optSyncope ? 1 : 0) | (optSkipSGML ? 2 : 0);

        const tb = enc.encode(data);
        const tp = scratchFor(tb.length);
        new Uint8Array(mem.buffer).set(tb, tp);

        let result;
        const isBuiltin = builtinNames.has(from) && builtinNames.has(to) && !customSchemes.has(from) && !customSchemes.has(to);
        if (isBuiltin) {
            const fp = namePtr(from);
            const top = namePtr(to);
            const rp = ex.sanscript_transliterate(tp, tb.length, fp.ptr, fp.len, top.ptr, top.len, flags, outLenPtr);
            result = readOut(rp);
        } else {
            const blob = encodeCustomPair(from, Sanscript.schemes[from], to, Sanscript.schemes[to]);
            const bp = ex.sanscript_alloc(blob.length);
            new Uint8Array(mem.buffer).set(blob, bp);
            const rp = ex.sanscript_transliterate_custom(tp, tb.length, bp, blob.length, flags, outLenPtr);
            ex.sanscript_dealloc(bp);
            result = readOut(rp);
        }

        if (optPreferred && typeof optPreferred[to] === "object") {
            const rep = optPreferred[to];
            const keys = Object.keys(rep);
            for (let i = 0; i < keys.length; i++) {
                result = result.split(keys[i]).join(rep[keys[i]]);
            }
        }
        return result;
    };

    Sanscript.transliterateWordwise = function (data, from, to, options) {
        options = options || {};
        const words = data.split(/\s+/);
        return words.map(function (word) {
            return [word, Sanscript.t(word, from, to, options)];
        });
    };

    if (typeof define === "function" && define.amd) {
        define(function () {
            return Sanscript;
        });
    } else if (typeof exports !== "undefined") {
        if (typeof module !== "undefined" && module.exports) {
            exports = Sanscript;
            module.exports = Sanscript;
        }
        exports.Sanscript = Sanscript;
    } else {
        global.Sanscript = Sanscript;
    }
}

exportSanscriptSingleton(this, SANSCRIPT_WASM_BASE64);
