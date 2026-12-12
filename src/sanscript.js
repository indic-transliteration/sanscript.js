/**
 * Sanscript
 *
 * Sanscript is a Sanskrit transliteration library. Currently, it supports
 * other Indian languages only incidentally.
 *
 * License: MIT
 */

function exportSanscriptSingleton (global, schemes, devanagariVowelToMarks) {
    "use strict";

    const Sanscript = {};
    // First, we define the Sanscript singleton, with its variables and methods.
    Sanscript.defaults = {
        "skip_sgml"            : false,
        "syncope"              : false,
        "preferred_alternates" : {},
    };

    const DETECTION_PATTERNS = {
        SCHEMES : [
            ['Bengali', 0x0980],
            ['Devanagari', 0x0900],
            ['Gujarati', 0x0a80],
            ['Gurmukhi', 0x0a00],
            ['Kannada', 0x0c80],
            ['Malayalam', 0x0d00],
            ['Oriya', 0x0b00],
            ['Tamil', 0x0b80],
            ['Telugu', 0x0c00],
            ['HK', null],
            ['IAST', null],
            ['ITRANS', null],
            ['Kolkata', null],
            ['SLP1', null],
            ['Velthuis', null],
        ],
        // Start of the Devanagari block.
        BRAHMIC_FIRST_CODE_POINT : 0x0900,

        // End of the Malayalam block.
        BRAHMIC_LAST_CODE_POINT : 0x0d7f,

        // Match on special Roman characters
        RE_IAST_OR_KOLKATA_ONLY : /[āīūṛṝḷḹēōṃḥṅñṭḍṇśṣḻ]/,

        // Match on chars shared by ITRANS and Velthuis
        RE_ITRANS_OR_VELTHUIS_ONLY : /aa|ii|uu|~n/,

        // Match on ITRANS-only
        RE_ITRANS_ONLY : /ee|oo|\^[iI]|RR[iI]|L[iI]|~N|N\^|Ch|chh|JN|sh|Sh|\.a/,

        // Match on Kolkata-specific Roman characters
        RE_KOLKATA_ONLY : /[ēō]/,

        // Match on SLP1-only characters and bigrams
        RE_SLP1_ONLY : RegExp(['[fFxXEOCYwWqQPB]|kz|Nk|Ng|tT|dD|Sc|Sn|',
            '[aAiIuUfFxXeEoO]R|',
            'G[yr]|(\\W|^)G'].join('')),

        // Match on Velthuis-only characters
        RE_VELTHUIS_ONLY : /\.[mhnrlntds]|"n|~s/,

    };

    /**
     * Detect the transliteration scheme of the given text
     * @param {string} text - Input text to analyze
     * @returns {string} - Detected scheme name or 'Unknown'
     */
    Sanscript.detect = function (text) {
        const Scheme = {};
        for (let i = 0; i < DETECTION_PATTERNS.SCHEMES.length; i++) {
            const value = DETECTION_PATTERNS.SCHEMES[i][0];
            Scheme[value] = value;
        }
        // Schemes sorted by Unicode code point. Ignore schemes with none defined.
        const BLOCKS = DETECTION_PATTERNS.SCHEMES
            .filter(function (x) {
                return x[1];
            })  // keep non-null
            .sort(function (x, y) {
                return y[1] - x[1];
            });  // sort by code point
        // Brahmic schemes are all within a specific range of code points.
        for (let i = 0; i < text.length; i++) {
            const L = text[i];
            const code = L.charCodeAt(L);
            if (code >= DETECTION_PATTERNS.BRAHMIC_FIRST_CODE_POINT && code <= DETECTION_PATTERNS.BRAHMIC_LAST_CODE_POINT) {
                for (let j = 0; j < BLOCKS.length; j++) {
                    const block = BLOCKS[j];
                    if (code >= block[1]) {
                        return block[0];
                    }
                }
            }
        }

        // Romanizations
        if (DETECTION_PATTERNS.RE_IAST_OR_KOLKATA_ONLY.test(text)) {
            if (DETECTION_PATTERNS.RE_KOLKATA_ONLY.test(text)) {
                return Scheme.Kolkata;
            }
            return Scheme.IAST;
        }

        if (DETECTION_PATTERNS.RE_ITRANS_ONLY.test(text)) {
            return Scheme.ITRANS;
        }

        if (DETECTION_PATTERNS.RE_SLP1_ONLY.test(text)) {
            return Scheme.SLP1;
        }

        if (DETECTION_PATTERNS.RE_VELTHUIS_ONLY.test(text)) {
            return Scheme.Velthuis;
        }

        if (DETECTION_PATTERNS.RE_ITRANS_OR_VELTHUIS_ONLY.test(text)) {
            return Scheme.ITRANS;
        }

        return Scheme.HK;

    };


    /* Schemes
     * =======
     * Schemes are of two kinds: "Brahmic" and "roman." "Brahmic" schemes
     * describe abugida scripts found in India. "Roman" schemes describe
     * manufactured alphabets that are meant to describe or encode Brahmi
     * scripts. Abugidas and alphabets are processed by separate algorithms
     * because of the unique difficulties involved with each.
     *
     * Brahmic consonants are stated without a virama. Roman consonants are
     * stated without the vowel 'a'.
     *
     * (Since "abugida" is not a well-known term, Sanscript uses "Brahmic"
     * and "roman" for clarity.)
     */
    Sanscript.schemes = schemes;
    // Set of names of schemes
    const romanSchemes = {};

    // Maps built by makeMap(), one per from/to pair, each with the options
    // and scheme objects it was built from: {from: {to: {map, options,
    // fromScheme, toScheme}}}. A map is reused only if all of these match.
    const cache = {};

    /**
     * Add a Brahmic scheme to Sanscript.
     *
     * Schemes are of two types: "Brahmic" and "roman". Brahmic consonants
     * have an inherent vowel sound, but roman consonants do not. This is the
     * main difference between these two types of scheme.
     *
     * A scheme definition is an object ("{}") that maps a group name to a
     * list of characters. For illustration, see the "devanagari" scheme at
     * the top of this file.
     *
     * You can use whatever group names you like, but for the best results,
     * you should use the same group names that Sanscript does.
     *
     * @param name    the scheme name
     * @param scheme  the scheme data itself. This should be constructed as
     *                described above.
     */
    Sanscript.addBrahmicScheme = function (name, scheme) {
        Sanscript.schemes[name] = scheme;
    };

    /**
     * Add a roman scheme to Sanscript.
     *
     * See the comments on Sanscript.addBrahmicScheme. The "vowel_marks" field
     * can be omitted.
     *
     * @param name    the scheme name
     * @param scheme  the scheme data itself
     */
    Sanscript.addRomanScheme = function (name, scheme) {
        if (!("vowel_marks" in scheme)) {
            scheme.vowel_marks = {};
            for (const [key, value] of Object.entries(scheme.vowels)) {
                if (key != "अ") {
                    scheme.vowel_marks[devanagariVowelToMarks[key]] = value;
                }
            }
        }
        Sanscript.schemes[name] = scheme;
        romanSchemes[name] = true;
    };


    // Set up various schemes
    (function () {
        // Set up roman schemes
        const capitalize = function (text) {
            return text.charAt(0).toUpperCase() + text.substring(1, text.length);
        };
        const addCapitalAlternates = function (codeList, alternatesMap) {
            for (const v of codeList) {
                const initAlternatesList = alternatesMap[v] || [];
                let alternatesList = initAlternatesList;
                alternatesList = alternatesList.concat(capitalize(v));
                for (const alternate of initAlternatesList) {
                    alternatesList = alternatesList.concat(capitalize(alternate));
                }
                alternatesMap[v] = alternatesList;
            }
        };
        addCapitalAlternates(Object.values(schemes.iast.vowels), schemes.iast.alternates);
        addCapitalAlternates(Object.values(schemes.iast.consonants), schemes.iast.alternates);
        addCapitalAlternates(Object.values(schemes.iast.extra_consonants), schemes.iast.alternates);
        addCapitalAlternates(["oṃ"], schemes.iast.alternates);
        addCapitalAlternates(Object.values(schemes.kolkata_v2.vowels), schemes.kolkata_v2.alternates);
        addCapitalAlternates(Object.values(schemes.kolkata_v2.consonants), schemes.kolkata_v2.alternates);
        addCapitalAlternates(Object.values(schemes.kolkata_v2.extra_consonants), schemes.kolkata_v2.alternates);

        addCapitalAlternates(Object.values(schemes.iso.vowels), schemes.iso.alternates);
        addCapitalAlternates(Object.values(schemes.iso.consonants), schemes.iso.alternates);
        addCapitalAlternates(Object.values(schemes.iso.extra_consonants), schemes.iso.alternates);
        addCapitalAlternates(["ōṁ"], schemes.iso.alternates);

        // These schemes already belong to Sanscript.schemes. But by adding
        // them again with `addRomanScheme`, we automatically build up
        // `romanSchemes` and define a `vowel_marks` field for each one.
        for (const [schemeName, scheme] of Object.entries(schemes)) {
            if (scheme.isRomanScheme) {
                Sanscript.addRomanScheme(schemeName, scheme);
            }
        }

    }());

    /**
     * Create a map from every character in `from` to its partner in `to`.
     * Also, store any "marks" that `from` might have.
     *
     * @param from     input scheme
     * @param to       output scheme
     * @param options  scheme options
     */
    const makeMap = function (from, to, _options) {
        const consonants = {};
        const fromScheme = Sanscript.schemes[from];
        const letters = {};
        const tokenLengths = [];
        const marks = {};
        const accents = {};
        const vowels = {};
        const toScheme = Sanscript.schemes[to];

        const alternates = fromScheme["alternates"] || {};
        // Tamil-family scripts write ka/kha/ga/gha (etc.) with one letter.
        // For those, the first consonant listed for a letter is its reading
        // (க is ka), so later ones must not replace it. Other schemes keep
        // the last-wins behaviour that existing mappings rely on.
        const firstSoundWins = ["tamil", "brahmi_tamil", "vattelutu"].includes(from);
        const primaryConsonants = new Set();

        for (const group in fromScheme) {
            if (!{}.hasOwnProperty.call(fromScheme, group)) {
                continue;
            }
            if (["alternates", "accented_vowel_alternates", "isRomanScheme"].includes(group)) {
                continue;
            }
            const fromGroup = fromScheme[group];
            const toGroup = toScheme[group];
            if (toGroup === undefined) {
                continue;
            }
            for (const [key, F] of Object.entries(fromGroup)) {
                let T = toGroup[key];
                if (T === undefined) {
                    continue;
                }
                if (T == "" && !["virama", "zwj", "skip"].includes(group)) {
                    T = F;
                }
                const alts = alternates[F] || [];
                const numAlts = alts.length;
                let j = 0;

                tokenLengths.push(F.length);
                for (j = 0; j < numAlts; j++) {
                    tokenLengths.push(alts[j].length);
                }

                if (group === "vowel_marks" || group === "virama") {
                    marks[F] = T;
                    for (j = 0; j < numAlts; j++) {
                        marks[alts[j]] = T;
                    }
                } else {
                    const isConsonant = group === "consonants" || group === "extra_consonants";
                    if (!(firstSoundWins && isConsonant && primaryConsonants.has(F))) {
                        letters[F] = T;
                    }
                    for (j = 0; j < numAlts; j++) {
                        letters[alts[j]] = T;
                    }
                    if (group === "vowels") {
                        vowels[F] = T;
                        for (j = 0; j < numAlts; j++) {
                            vowels[alts[j]] = T;
                        }
                    }
                    if (isConsonant) {
                        if (!(firstSoundWins && primaryConsonants.has(F))) {
                            consonants[F] = T;
                            primaryConsonants.add(F);
                        }

                        for (j = 0; j < numAlts; j++) {
                            consonants[alts[j]] = T;
                        }
                    }
                    if (group === "accents") {
                        accents[F] = T;

                        for (j = 0; j < numAlts; j++) {
                            accents[alts[j]] = T;
                        }
                    }
                }
            }
        }

        if (fromScheme["accented_vowel_alternates"]) {
            for (const baseAccentedVowel of Object.keys(fromScheme["accented_vowel_alternates"])) {
                const synonyms = fromScheme.accented_vowel_alternates[baseAccentedVowel];
                for (const accentedVowel of synonyms) {
                    const baseVowel = baseAccentedVowel.substring(0, baseAccentedVowel.length - 1);
                    const sourceAccent = baseAccentedVowel[baseAccentedVowel.length - 1];
                    const targetAccent = accents[sourceAccent] || sourceAccent;
                    // Roman a does not map to any brAhmic vowel mark. Hence "" below.
                    marks[accentedVowel] = (marks[baseVowel] || "") + targetAccent;
                    if (!letters[baseVowel]) {
                        console.error(baseVowel, targetAccent, letters);
                    }
                    letters[accentedVowel] = letters[baseVowel].concat(targetAccent);
                    vowels[accentedVowel] = letters[accentedVowel];
                }
            }
        }



        return {
            consonants     : consonants,
            accents        : accents,
            vowels         : vowels,
            fromRoman      : fromScheme.isRomanScheme,
            letters        : letters,
            marks          : marks,
            maxTokenLength : Math.max.apply(Math, tokenLengths),
            toRoman        : toScheme.isRomanScheme,
            virama         : toScheme.virama["्"],
            toSchemeA      : toScheme.vowels["अ"],
            fromSchemeA    : fromScheme.vowels["अ"],
            // ॐ is often spelled just like ओ + ं (e.g. "oṃ" in IAST).
            ambiguousOm    : fromScheme.vowels["ओ"] + (fromScheme.yogavaahas || {})["ं"],
            from           : from,
            to             : to,
        };
    };

    /**
     * Join the values of a scheme category (e.g. accents) into the body of a
     * regular expression character class. Values such as "\\" or "^" in
     * slp1_accented must be escaped there.
     *
     * @param category  an object whose values are the characters to match
     * @return          the escaped character class body
     */
    const charClass = function (category) {
        return Object.values(category).join("").replace(/[\\\]^-]/g, "\\$&");
    };

    /**
     * Index the tokens of the given maps for matchToken(): the set of tokens
     * at most `maxLength` UTF-16 code units long, and for each first
     * character, the length of the longest token that starts with it.
     *
     * @param maxLength  the longest token length to consider
     * @param maps       objects whose own keys are the tokens
     * @return           the token index
     */
    const makeTokenIndex = function (maxLength, ...maps) {
        const tokens = Object.create(null);
        const longestByFirstChar = Object.create(null);
        for (const m of maps) {
            for (const key of Object.keys(m)) {
                if (key.length > 0 && key.length <= maxLength) {
                    tokens[key] = true;
                    const first = key.charAt(0);
                    if (!(longestByFirstChar[first] >= key.length)) {
                        longestByFirstChar[first] = key.length;
                    }
                }
            }
        }
        return {tokens, longestByFirstChar};
    };

    /**
     * Return the longest token that starts at `pos`. Only lengths up to the
     * longest token beginning with that character are tried, so most
     * positions need one or two lookups instead of one per possible length.
     *
     * @param index  a token index from makeTokenIndex()
     * @param data   the string being transliterated
     * @param pos    the position to match at
     * @return       the token, or undefined if no token starts at `pos`
     */
    const matchToken = function (index, data, pos) {
        const first = data.charAt(pos);
        let len = index.longestByFirstChar[first];
        if (len === undefined) {
            return undefined;
        }
        if (len === 1) {
            // The only token starting with this character is the character.
            return first;
        }
        for (; len > 1; len--) {
            const token = data.substr(pos, len);
            if (index.tokens[token] === true) {
                return token;
            }
        }
        return index.tokens[first] === true ? first : undefined;
    };

    /**
     * Transliterate from a romanized script.
     *
     * @param data     the string to transliterate
     * @param map      map data generated from makeMap()
     * @param options  transliteration options
     * @return         the finished string
     */
    const transliterateRoman = function (data, map, options) {
        const buf = [];
        const consonants = map.consonants;
        const dataLength = data.length;
        const letters = map.letters;
        const marks = map.marks;
        const maxTokenLength = map.maxTokenLength;
        const optSkipSGML = options.skip_sgml;
        const optSyncope = options.syncope;
        const toRoman = map.toRoman;
        const virama = map.virama;
        const fromIsoToBrahmic = map.from === "iso" && !toRoman;

        let hadConsonant = false;
        let shortAEnd = -1;
        let hiatusVowelAt = -1;

        // Transliteration state. It's controlled by these values:
        // - `skippingSGML`: are we in SGML?
        // - `toggledTrans`: are we in a toggled region?
        //
        // We combine these values into a single variable `skippingTrans`:
        //
        //     `skippingTrans` = skippingSGML || toggledTrans;
        //
        // If (and only if) this value is true, don't transliterate.
        let skippingSGML = false;
        let skippingTrans = false;
        let toggledTrans = false;

        // Push a token found in `letters`, handling the implicit vowel.
        const pushLetter = function (token, letter) {
            if (toRoman) {
                buf.push(letter);
            } else {
                // Ignore 'a' and force vowels to appear as marks if we've
                // just seen a consonant.
                if (hadConsonant) {
                    const mark = marks[token];
                    if (mark) {
                        buf.push(mark);
                    } else if (token !== map.fromSchemeA) {
                        buf.push(virama);
                        buf.push(letter);
                    }
                } else {
                    buf.push(letter);
                }
                hadConsonant = token in consonants;
            }
        };

        // Push a character that is not transliterated.
        const pushOther = function (token) {
            if (hadConsonant) {
                hadConsonant = false;
                if (!optSyncope) {
                    buf.push(virama);
                }
            }
            buf.push(token);
        };

        if (map.romanTokens === undefined) {
            map.romanTokens = makeTokenIndex(maxTokenLength, letters);
        }
        const tokenIndex = map.romanTokens;

        // `pos` is where the next token starts. (The scanner used to copy the
        // next `maxTokenLength` characters into a buffer, which was always
        // data.substr(pos, maxTokenLength), so we read `data` directly.)
        let pos = 0;
        while (pos < dataLength) {
            const L = data.charAt(pos);

            // Fast path: ordinary text, outside SGML and toggled regions.
            // Take the longest token in `letters` that starts here.
            if (!skippingSGML && !toggledTrans && L !== "<" && L !== "#") {
                // ISO 15919, rule 15: after a short "a", a ":" marks a vowel
                // hiatus. If the next token is i or u (possibly accented,
                // NFC or NFD), replace the pending ":" with the independent
                // vowel. Any other vowel clears the hiatus and falls
                // through to normal processing.
                if (fromIsoToBrahmic && pos === hiatusVowelAt) {
                    let consumedHiatus = false;
                    const maxLen = Math.min(maxTokenLength, dataLength - pos);
                    for (let len = maxLen; len > 0; len--) {
                        const vowel = data.substr(pos, len).toLowerCase().normalize("NFC");
                        if (map.vowels[vowel] !== undefined) {
                            hiatusVowelAt = -1;
                            if (["i", "u", "í", "ì", "ú", "ù"].includes(vowel)) {
                                buf.pop();
                                buf.push(letters[vowel]);
                                pos += len;
                                consumedHiatus = true;
                            }
                            break;
                        }
                    }
                    if (consumedHiatus) {
                        continue;
                    }
                }

                // Pending hiatus colon, immediately after a short "a".
                if (fromIsoToBrahmic && pos === shortAEnd && L === ":") {
                    buf.push(":");
                    hiatusVowelAt = pos + 1;
                    pos += 1;
                    continue;
                }

                let token = matchToken(tokenIndex, data, pos);

                // After a consonant, an ambiguous ॐ can only be a vowel mark,
                // so take the longest shorter token instead.
                if (token !== undefined && hadConsonant && token === map.ambiguousOm) {
                    token = undefined;
                    for (let len = map.ambiguousOm.length - 1; len > 0; len--) {
                        const shorter = data.substr(pos, len);
                        if (letters[shorter] !== undefined) {
                            token = shorter;
                            break;
                        }
                    }
                }

                if (token !== undefined) {
                    pushLetter(token, letters[token]);
                    pos += token.length;
                    if (fromIsoToBrahmic && (token === "a" || token === "A")) {
                        shortAEnd = pos;
                    }
                } else {
                    pushOther(L);
                    pos += 1;
                }
                continue;
            }

            // Slow path: SGML, toggled regions and their markers ("<", ">",
            // "##"). Try every token length, longest first.
            const tokenBuffer = data.substr(pos, maxTokenLength);
            for (let j = 0; j < maxTokenLength; j++) {
                const token = tokenBuffer.substr(0, maxTokenLength - j);

                if (skippingSGML === true) {
                    skippingSGML = (token !== ">");
                } else if (token === "<") {
                    skippingSGML = optSkipSGML;
                } else if (token === "##") {
                    toggledTrans = !toggledTrans;
                    pos += 2;
                    break;
                }
                skippingTrans = skippingSGML || toggledTrans;
                // ISO 15919, rule 15 (as in the fast path above).
                if (fromIsoToBrahmic && !skippingTrans && pos === hiatusVowelAt) {
                    const vowel = token.toLowerCase().normalize("NFC");
                    if (map.vowels[vowel] !== undefined) {
                        hiatusVowelAt = -1;
                        if (["i", "u", "í", "ì", "ú", "ù"].includes(vowel)) {
                            buf.pop();
                            buf.push(letters[vowel]);
                            pos += token.length;
                            break;
                        }
                    }
                }
                // After a consonant, an ambiguous ॐ can only be a vowel mark.
                const isVowelMark = hadConsonant && token === map.ambiguousOm;
                const letter = letters[token];
                if (letter !== undefined && !skippingTrans && !isVowelMark) {
                    pushLetter(token, letter);
                    pos += token.length;
                    if (fromIsoToBrahmic && (token === "a" || token === "A")) {
                        shortAEnd = pos;
                    }
                    break;
                } else if (fromIsoToBrahmic && !skippingTrans && token === ":" && pos === shortAEnd) {
                    buf.push(":");
                    hiatusVowelAt = pos + 1;
                    pos += 1;
                    break;
                } else if (j === maxTokenLength - 1) {
                    pushOther(token);
                    pos += 1;
                }
            }
        }
        if (hadConsonant && !optSyncope) {
            buf.push(virama);
        }
        let result = buf.join("");
        const toScheme = schemes[map.to];
        if (!toRoman && Object.keys(map.accents).length > 0) {
            if (map.accentPattern === undefined) {
                map.accentPattern = new RegExp(`([${charClass(map.accents)}])([${charClass(toScheme['yogavaahas'])}])`, "g");
            }
            result = result.replace(map.accentPattern, "$2$1");
        }

        return result;
    };

    /**
     * Transliterate from a Brahmic script.
     *
     * @param data     the string to transliterate
     * @param map      map data generated from makeMap()
     * @param options  transliteration options
     * @return         the finished string
     */
    const transliterateBrahmic = function (data, map, options) {
        const buf = [];
        const consonants = map.consonants;
        const letters = map.letters;
        const marks = map.marks;
        const maxTokenLength = map.maxTokenLength;
        const optSyncope = options.syncope;
        const toRoman = map.toRoman;
        // Digits, dandas and the like end a word, as non-letters do
        const symbols = new Set(Object.values(schemes[map.from]["symbols"] || {}));

        let danglingHash = false;
        let hadRomanConsonant = false;
        let afterShortA = false;
        const toIso = map.to === "iso";
        let temp;
        let skippingTrans = false;
        const toScheme = schemes[map.to];

        if (toRoman && Object.keys(map.accents).length > 0) {
            if (map.accentPattern === undefined) {
                map.accentPattern = new RegExp(`([${charClass(toScheme['yogavaahas'])}])([${charClass(map.accents)}])`, "g");
            }
            data = data.replace(map.accentPattern, "$2$1");
        }

        if (map.brahmicTokens === undefined) {
            map.brahmicTokens = makeTokenIndex(maxTokenLength, marks, letters);
        }
        const tokenIndex = map.brahmicTokens;

        const dataLength = data.length;
        for (let i = 0; i < dataLength;) {
            // Find the longest token in our map. A letter may be longer than one
            // UTF-16 code unit (e.g. Grantha) or one code point (e.g. nukta).
            // Anything else is taken one code unit at a time.
            const token = matchToken(tokenIndex, data, i);
            const L = token === undefined ? data.charAt(i) : token;
            i += L.length;

            // Toggle transliteration state
            if (L === "#") {
                if (danglingHash) {
                    skippingTrans = !skippingTrans;
                    danglingHash = false;
                } else {
                    danglingHash = true;
                }
                if (hadRomanConsonant) {
                    if (!optSyncope) {
                        buf.push(map.toSchemeA);
                    }
                    hadRomanConsonant = false;
                }
                afterShortA = false;
                continue;
            } else if (skippingTrans) {
                buf.push(L);
                afterShortA = false;
                continue;
            }

            if ((temp = marks[L]) !== undefined) {
                buf.push(temp);
                hadRomanConsonant = false;
                afterShortA = false;
            } else {
                if (danglingHash) {
                    buf.push("#");
                    danglingHash = false;
                }
                if (hadRomanConsonant) {
                    // With syncope, a consonant at the end of a word keeps
                    // no implicit "a", as in Hindi: राज → rAj.
                    if (!optSyncope || (letters[L] !== undefined && !symbols.has(L))) {
                        buf.push(map.toSchemeA);
                    }
                    hadRomanConsonant = false;
                }

                // Push transliterated letter if possible. Otherwise, push
                // the letter itself.
                if ((temp = letters[L])) {
                    buf.push(temp);
                    hadRomanConsonant = toRoman && (L in consonants);
                    if (toIso) {
                        // ISO 15919, rule 15: distinguish vowel hiatus from
                        // the diphthongs ai and au.
                        const vowel = map.vowels[L];
                        if (afterShortA && (vowel === "i" || vowel === "u")) {
                            buf[buf.length - 1] = ":" + buf[buf.length - 1];
                        }
                        afterShortA = hadRomanConsonant || vowel === "a";
                    }
                } else {
                    buf.push(L);
                }
            }
        }
        if (hadRomanConsonant && !optSyncope) {
            buf.push(map.toSchemeA);
        }
        return buf.join("");
    };

    /** Characters that may sit between a Tamil consonant and its superscript digit (single-character marks only). */
    const tamilSuperscriptMarks = function () {
        const scheme = schemes["tamil_superscripted"];
        return Object.values(scheme["vowel_marks"]).filter((x) => x.length === 1).join("") + scheme["virama"]["्"] + "॒॑";
    };

    /**
     * Transliterate from one script to another.
     *
     * @param data     the string to transliterate
     * @param from     the source script
     * @param to       the destination script
     * @param options  transliteration options
     * @return         the finished string
     */
    Sanscript.t = function (data, from, to, options) {
        if (!from) {
            from = Sanscript.detect(data).toLowerCase();
        }
        options = options || {};
        const cached = (cache[from] || {})[to];
        const cachedOptions = cached ? cached.options : {};
        const defaults = Sanscript.defaults;
        // A scheme replaced with addBrahmicScheme() or addRomanScheme()
        // needs a new map.
        let hasPriorState = cached !== undefined &&
            cached.fromScheme === Sanscript.schemes[from] &&
            cached.toScheme === Sanscript.schemes[to];
        let map;

        // Here we simultaneously build up an `options` object and compare
        // these options to the options from the last run.
        for (const key in defaults) {
            if ({}.hasOwnProperty.call(defaults, key)) {
                let value = defaults[key];
                if (key in options) {
                    value = options[key];
                }
                options[key] = value;

                // This comparison method is not generalizable, but since these
                // objects are associative arrays with identical keys and with
                // values of known type, it works fine here.
                if (value !== cachedOptions[key]) {
                    hasPriorState = false;
                }
            }
        }

        if (hasPriorState) {
            map = cached.map;
        } else {
            map = makeMap(from, to, options);
            cache[from] = cache[from] || {};
            cache[from][to] = {
                map        : map,
                options    : options,
                fromScheme : Sanscript.schemes[from],
                toScheme   : Sanscript.schemes[to],
            };
        }

        // Easy way out for "{\m+}", "\", and ".h".
        if (from === "itrans") {
            data = data.replace(/\{\\m\+\}/g, ".h.N");
            data = data.replace(/\.h/g, "");
            data = data.replace(/\\([^'`_]|$)/g, "##$1##");
        }
        if (from === "gurmukhi") {
            // Addak (U+0A71) doubles the next consonant; an aspirate doubles
            // as its unaspirated counterpart, e.g. ੱਖ = ਕ੍ਖ.
            const unaspirated = {"ਖ" : "ਕ", "ਘ" : "ਗ", "ਛ" : "ਚ", "ਝ" : "ਜ", "ਠ" : "ਟ", "ਢ" : "ਡ", "ਥ" : "ਤ", "ਧ" : "ਦ", "ਫ" : "ਪ", "ਭ" : "ਬ"};
            data = data.replace(/\u0A71([\u0A15-\u0A39\u0A59-\u0A5E])/g, (_, c) => (unaspirated[c] || c) + "\u0A4D" + c);
        }
        if (from === "tamil_superscripted") {
            // Move the digit from after to before a vowel mark / virama. The multi-character
            // marks that end in a digit (ṛ, ḷ, anusvara...) are kept as they are.
            const marks = tamilSuperscriptMarks();
            const keep = Object.values(schemes["tamil_superscripted"]["vowel_marks"]).concat(
                Object.values(schemes["tamil_superscripted"]["vowels"]),
                Object.values(schemes["tamil_superscripted"]["yogavaahas"])).filter((x) => x.length > 1 && /[²³⁴]$/.test(x));
            const pattern = "(" + keep.join("|") + ")|([" + marks + "]+)([²³⁴])";
            data = data.replace(new RegExp(pattern, "g"), (m, kept, mk, digit) => kept ? kept : digit + mk);
        }

        const fromShortcuts = schemes[from]["shortcuts"];
        // console.log(fromShortcuts);
        if (fromShortcuts) {
            for (const key in fromShortcuts) {
                const shortcut = fromShortcuts[key];
                // Use split and join to replace every occurrence, not just the first.
                if (key.includes(shortcut)) {
                    // An actually long "key" may already exist in the string
                    data = data.split(key).join(shortcut);
                }
                data = data.split(shortcut).join(key);
            }
        }

        let result = "";
        if (map.fromRoman) {
            result = transliterateRoman(data, map, options);
        } else {
            result = transliterateBrahmic(data, map, options);
        }
        // Apply shortcuts
        const toShortcuts = schemes[to]["shortcuts"];
        if (toShortcuts) {
            for (const key in toShortcuts) {
                const shortcut = toShortcuts[key];
                if (shortcut.includes(key)) {
                    // An actually long "shortcut" may already exist in the string
                    result = result.split(shortcut).join(key);
                }
                result = result.split(key).join(shortcut);
            }
        }
        if (to === "tamil_superscripted") {
            // The ṛ-type vowel marks contain a digit themselves, so only single-character marks are listed.
            const pattern = "([²³⁴])([" + tamilSuperscriptMarks() + "]+)";
            result = result.replace(new RegExp(pattern, "g"), "$2$1");
        }

        if(typeof options.preferred_alternates[to] == "object") {
            const keys = Object.keys(options.preferred_alternates[to]);
            for (let i = 0; i< keys.length; i++)
            {
                result = result.split(keys[i]).join(options.preferred_alternates[to][keys[i]]);
            }
        }

        return result;
    };

    /**
     * A function to transliterate each word, for the benefit of script learners.
     *
     * @param data
     * @param from
     * @param to
     * @param options
     */
    Sanscript.transliterateWordwise = function (data, from, to, options) {
        options = options || {};
        const words = data.split(/\s+/);
        const word_tuples = words.map(function (word) {
            const result = Sanscript.t(word, from, to, options);
            return [word, result];
        });
        return word_tuples;
    };



    // Now that Sanscript is fully defined, we now safely export it for use elsewhere.
    // The below block was copied from https://www.npmjs.com/package/sanscript .
    // define seems to be a requirejs thing https://requirejs.org/docs/whyamd.html#amd .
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

// The below comment avoids jslint failure.
/* global schemes devanagariVowelToMarks*/
exportSanscriptSingleton(this, schemes, devanagariVowelToMarks);
