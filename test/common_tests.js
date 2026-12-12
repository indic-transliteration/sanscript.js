/* globals QUnit, Sanscript */

// Runs the shared cases from https://github.com/indic-transliteration/common_tests
// (git submodule at test/data), which indic_transliteration_py also uses.
// Run `git submodule update --init` if test/data is empty.

if (typeof QUnit == "undefined") {
    QUnit = require("qunit"); // eslint-disable-line no-global-assign
}

if (typeof Sanscript == "undefined") {
    Sanscript = require("../sanscript"); // eslint-disable-line no-global-assign
}

const fs = require("fs");
const path = require("path");

const shared = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "transliterationTests.json"), "utf8"));

// Keys in the shared file that are named differently here.
const schemeNames = { slp : "slp1" };

// A case lists programs that cannot pass it in `nonSupportingPrograms`
// (a plain string or an array).
const PROGRAM = "js/sanscript";

// Known failures: "<direction> <description> | <script>" -> short cause.
// A listed case must still fail, so the list shrinks as bugs are fixed.
const NUKTA = "a lone nukta has no mapping";

const KNOWN_FAILURES = {
    "to Tests Capitalized ISO | iso"                                                          : "capitalised ISO input is mis-tokenised",
    "to Tests nuTka | oriya"                                                                  : NUKTA,
    "to Tests nuTka | gujarati"                                                               : NUKTA,
    "to Tests nuTka | assamese"                                                               : NUKTA,
    "to Tests nuTka | bengali"                                                                : NUKTA,
    "to Tests nuTka | kannada"                                                                : NUKTA,
    "to Tests nuTka | gurmukhi"                                                               : NUKTA,
    "from A general devanaagarii->X->devanaagarii test. Checks punctuations, OM. | optitrans" : "OPTITRANS long vowels and danda differ from the shared data",
    "from A general devanaagarii->X->devanaagarii test. Checks punctuations, OM. | slp1"      : "avagraha is Z, shared data has '",
    "from Tests La | optitrans"                                                               : "OPTITRANS long vowel: I, shared data has ii",
    "from Tests glyphs with nuTka | assamese"                                                 : "shared data contains a Devanagari ज़ in the Assamese string",
    "from Tests glyphs with nuTka | itrans"                                                   : "ITRANS vowel case: A, shared data has aa",
    "from Tests R RR | titus"                                                                 : "danda is ., shared data has //",
    "from Tests nuTka | oriya"                                                                : NUKTA,
    "from Tests nuTka | gujarati"                                                             : NUKTA,
    "from Tests nuTka | assamese"                                                             : NUKTA,
    "from Tests nuTka | bengali"                                                              : NUKTA,
    "from Tests nuTka | kannada"                                                              : NUKTA,
    "from Tests nuTka | gurmukhi"                                                             : NUKTA,
};

function cases (section) {
    const out = [];
    for (const test of shared[section]) {
        if ([].concat(test.nonSupportingPrograms || []).includes(PROGRAM)) {
            continue;
        }
        for (const key of Object.keys(test)) {
            const script = schemeNames[key] || key;
            if (script !== "dev" && typeof test[key] === "string" && Sanscript.schemes[script]) {
                out.push({ script, text : test[key], dev : test.dev, description : test.description });
            }
        }
    }
    return out;
}

function check (assert, label, passes, detail) {
    if (label in KNOWN_FAILURES) {
        assert.notOk(passes, `${label}: now passes, remove it from KNOWN_FAILURES`);
    } else {
        assert.ok(passes, `${label}: ${detail}`);
    }
}

QUnit.module("Common tests");

for (const section of ["to_devanaagarii", "devanaagarii_round_trip"]) {
    QUnit.test(`${section}: script -> Devanagari`, (assert) => {
        for (const { script, text, dev, description } of cases(section)) {
            const got = Sanscript.t(text, script, "devanagari");
            check(assert, `to ${description} | ${script}`, got === dev, `got ${got}, expected ${dev}`);
        }
    });
}

for (const section of ["from_devanaagarii", "devanaagarii_round_trip"]) {
    QUnit.test(`${section}: Devanagari -> script`, (assert) => {
        for (const { script, text, dev, description } of cases(section)) {
            const got = Sanscript.t(dev, "devanagari", script);
            check(assert, `from ${description} | ${script}`, got === text, `got ${got}, expected ${text}`);
        }
    });
}
