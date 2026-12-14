const { execFileSync } = require("child_process");
const fsp = require("fs").promises;
const path = require("path");

async function main () {
    const rootDir = path.dirname(__dirname);
    const rustDir = path.join(rootDir, "rust-wasm");
    execFileSync(
        "cargo",
        ["build", "--release", "--target", "wasm32-unknown-unknown", "--manifest-path", path.join(rustDir, "Cargo.toml")],
        { stdio : "inherit" },
    );
    const wasmPath = path.join(rustDir, "target", "wasm32-unknown-unknown", "release", "sanscript_wasm.wasm");
    const wasmBytes = await fsp.readFile(wasmPath);
    const wasmB64 = wasmBytes.toString("base64");
    const srcJs = await fsp.readFile(path.join(rootDir, "src", "sanscript.js"), "utf8");
    const assembled = `const SANSCRIPT_WASM_BASE64 = ${JSON.stringify(wasmB64)};\n${srcJs}`;
    await fsp.writeFile(path.join(rootDir, "sanscript.es6.js"), assembled);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
