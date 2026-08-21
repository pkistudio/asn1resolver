((root, factory) => {
  let derEditor;
  let derEditorOidResolver;

  if (typeof module === 'object' && module.exports) {
    derEditor = require('@pkistudio/dereditor');
    derEditorOidResolver = require('@pkistudio/dereditor/oid-resolver');
  } else {
    derEditor = root?.DerEditorCore;
    derEditorOidResolver = root?.DerEditorOidResolver;
  }

  const api = factory(derEditor, derEditorOidResolver);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Asn1Resolver = api;
})(typeof globalThis !== 'undefined' ? globalThis : undefined, (derEditor, derEditorOidResolver) => {
  'use strict';

  const VERSION = '0.1.0';

  const TAG_CLASS_NAMES = Object.freeze([
    'universal',
    'application',
    'context',
    'private'
  ]);

  const UNIVERSAL_TAG_NAMES = Object.freeze({
    1: 'BOOLEAN',
    2: 'INTEGER',
    3: 'BIT STRING',
    4: 'OCTET STRING',
    5: 'NULL',
    6: 'OBJECT IDENTIFIER',
    7: 'ObjectDescriptor',
    10: 'ENUMERATED',
    12: 'UTF8String',
    13: 'RELATIVE-OID',
    16: 'SEQUENCE',
    17: 'SET',
    18: 'NumericString',
    19: 'PrintableString',
    20: 'TeletexString',
    21: 'VideotexString',
    22: 'IA5String',
    23: 'UTCTime',
    24: 'GeneralizedTime',
    25: 'GraphicString',
    26: 'VisibleString',
    27: 'GeneralString',
    28: 'UniversalString',
    30: 'BMPString'
  });

  const PRIMITIVE_TAGS = Object.freeze({
    boolean: 1,
    integer: 2,
    bitString: 3,
    octetString: 4,
    null: 5,
    objectIdentifier: 6,
    objectDescriptor: 7,
    enumerated: 10,
    utf8String: 12,
    relativeOid: 13,
    numericString: 18,
    printableString: 19,
    teletexString: 20,
    videotexString: 21,
    ia5String: 22,
    utcTime: 23,
    generalizedTime: 24,
    graphicString: 25,
    visibleString: 26,
    generalString: 27,
    universalString: 28,
    bmpString: 30
  });

  const PRIMITIVE_TOKENS = Object.freeze({
    BOOLEAN: 'boolean',
    INTEGER: 'integer',
    ENUMERATED: 'enumerated',
    NULL: 'null',
    UTF8STRING: 'utf8String',
    NUMERICSTRING: 'numericString',
    PRINTABLESTRING: 'printableString',
    TELETEXSTRING: 'teletexString',
    T61STRING: 'teletexString',
    VIDEOTEXSTRING: 'videotexString',
    IA5STRING: 'ia5String',
    UTCTIME: 'utcTime',
    GENERALIZEDTIME: 'generalizedTime',
    GRAPHICSTRING: 'graphicString',
    VISIBLESTRING: 'visibleString',
    GENERALSTRING: 'generalString',
    UNIVERSALSTRING: 'universalString',
    BMPSTRING: 'bmpString',
    OBJECTDESCRIPTOR: 'objectDescriptor'
  });

  const LOCAL_OID_NAMES = Object.freeze({
    '1.2.840.10045.2.1': 'ecPublicKey',
    '1.2.840.10045.3.1.7': 'prime256v1',
    '1.2.840.113549.1.1.1': 'rsaEncryption',
    '1.2.840.113549.1.1.11': 'sha256WithRSAEncryption',
    '1.2.840.113549.1.7.1': 'data',
    '1.2.840.113549.1.7.2': 'signedData',
    '1.2.840.113549.1.9.14': 'extensionRequest',
    '2.5.4.3': 'commonName',
    '2.5.29.14': 'subjectKeyIdentifier',
    '2.5.29.15': 'keyUsage',
    '2.5.29.17': 'subjectAltName',
    '2.5.29.19': 'basicConstraints'
  });

  const bundledOidNames = derEditorOidResolver?.names && typeof derEditorOidResolver.names === 'object'
    ? derEditorOidResolver.names
    : {};
  const OID_NAMES = Object.freeze({ ...bundledOidNames, ...LOCAL_OID_NAMES });
  const oidResolver = Object.freeze({
    names: OID_NAMES,
    resolve(oid) {
      return OID_NAMES[String(oid)] || '';
    },
    create(extraNames = {}) {
      const names = Object.freeze({ ...OID_NAMES, ...normalizeOidNames(extraNames) });
      return Object.freeze({
        names,
        resolve(oid) {
          return names[String(oid)] || '';
        }
      });
    }
  });

  function normalizeOidNames(names) {
    if (!names || typeof names !== 'object' || Array.isArray(names)) {
      throw new TypeError('OID names must be an object keyed by dotted OID strings');
    }
    return names;
  }

  function requireDerEditor() {
    if (!derEditor || typeof derEditor.parseInput !== 'function') {
      throw new Error('ASN.1 Resolver requires @pkistudio/dereditor Core. Load dereditor-core.js before asn1resolver-core.js.');
    }
    return derEditor;
  }

  function parseInput(input, options = {}) {
    return requireDerEditor().parseInput(input, options);
  }

  async function parseInputToTlvNodes(input, options = {}) {
    const document = parseInput(input, options);
    return document.nodes.map((node) => derEditorNodeToTlvNode(node, options));
  }

  function derEditorNodeToTlvNode(node, options = {}) {
    if (!node || typeof node !== 'object') throw new TypeError('A DerEditor node object is required');
    const core = requireDerEditor();
    const tagClass = normalizeTagClass(node.tagClass);
    const valueBytes = normalizeBytes(node.valueBytes);
    const oid = tagClass === 'universal' && node.tagNumber === 6 && valueBytes.length > 0
      ? core.decodeOid(valueBytes)
      : undefined;
    const resolver = options.oidResolver || oidResolver;
    const oidName = oid ? resolveOidName(resolver, oid) : undefined;
    return {
      id: node.id === undefined ? undefined : String(node.id),
      tagClass,
      tagNumber: Number(node.tagNumber),
      constructed: Boolean(node.constructed),
      tagName: core.getTagName(node),
      valueBytes,
      encodedBytes: core.encodeNode(node),
      value: core.describeValue(node),
      oid,
      oidName: oidName || undefined,
      children: Array.isArray(node.children)
        ? node.children.map((child) => derEditorNodeToTlvNode(child, options))
        : [],
      start: numberOrUndefined(node.start),
      end: numberOrUndefined(node.end),
      encapsulated: Boolean(node.encapsulated),
      indefinite: Boolean(node.indefinite)
    };
  }

  function normalizeTagClass(value) {
    if (typeof value === 'number' && TAG_CLASS_NAMES[value]) return TAG_CLASS_NAMES[value];
    const normalized = String(value || '').toLowerCase();
    if (normalized === 'context-specific') return 'context';
    if (TAG_CLASS_NAMES.includes(normalized)) return normalized;
    throw new TypeError(`Unsupported tag class: ${value}`);
  }

  function normalizeBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (Array.isArray(value)) return new Uint8Array(value);
    return new Uint8Array();
  }

  function numberOrUndefined(value) {
    return Number.isFinite(value) ? Number(value) : undefined;
  }

  function resolveOidName(resolver, oid) {
    if (typeof resolver === 'function') return resolver(oid) || '';
    if (resolver && typeof resolver.resolve === 'function') return resolver.resolve(oid) || '';
    if (resolver && typeof resolver === 'object') return resolver[oid] || '';
    return '';
  }

  function tokenizeAsn1(source) {
    if (typeof source !== 'string') throw new TypeError('ASN.1 definition source must be a string');
    const cleaned = source
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\r\n]*/g, ' ');
    const pattern = /::=|\.\.\.|[A-Za-z][A-Za-z0-9-]*|-?\d+|"(?:[^"\\]|\\.)*"|'[^']*'[BbHh]?|[{}\[\](),;|.:]/g;
    const tokens = [];
    let match;
    while ((match = pattern.exec(cleaned)) !== null) tokens.push(match[0]);
    return tokens;
  }

  class SchemaParser {
    constructor(source) {
      this.tokens = tokenizeAsn1(source);
      this.index = 0;
    }

    parseModules() {
      const modules = [];
      while (this.index < this.tokens.length) {
        const definitionsIndex = this.findToken('DEFINITIONS', this.index);
        if (definitionsIndex < 1) break;
        const name = this.tokens[definitionsIndex - 1];
        if (!isIdentifier(name)) {
          this.index = definitionsIndex + 1;
          continue;
        }
        this.index = definitionsIndex + 1;
        const headerTokens = [];
        while (this.index < this.tokens.length && upper(this.peek()) !== 'BEGIN') {
          headerTokens.push(this.consume());
        }
        this.expect('BEGIN');
        const tagDefault = readTagDefault(headerTokens);
        const module = { name, tagDefault, types: [] };
        while (this.index < this.tokens.length && upper(this.peek()) !== 'END') {
          if (isTypeReference(this.peek()) && this.peek(1) === '::=') {
            const typeName = this.consume();
            this.consume();
            const type = this.parseType(module);
            module.types.push({ name: typeName, type });
            if (this.peek() === ';') this.consume();
          } else {
            this.skipUnknownStatement();
          }
        }
        this.expect('END');
        modules.push(module);
      }
      if (modules.length === 0) throw this.error('No ASN.1 module definition was found');
      return modules;
    }

    parseType(module) {
      if (this.peek() === '[') return this.parseTaggedType(module);

      const token = this.peek();
      const keyword = upper(token);
      let type;

      if (keyword === 'SEQUENCE') {
        this.consume();
        this.skipLeadingSizeConstraint();
        if (upper(this.peek()) === 'OF') {
          this.consume();
          type = { kind: 'sequenceOf', elementType: this.parseType(module) };
        } else if (this.peek() === '{') {
          type = { kind: 'sequence', fields: this.parseFields(module) };
        } else {
          throw this.error('SEQUENCE must be followed by OF or a field list');
        }
      } else if (keyword === 'SET') {
        this.consume();
        this.skipLeadingSizeConstraint();
        if (upper(this.peek()) === 'OF') {
          this.consume();
          type = { kind: 'setOf', elementType: this.parseType(module) };
        } else if (this.peek() === '{') {
          type = { kind: 'set', fields: this.parseFields(module) };
        } else {
          throw this.error('SET must be followed by OF or a field list');
        }
      } else if (keyword === 'CHOICE') {
        this.consume();
        type = { kind: 'choice', alternatives: this.parseFields(module, true) };
      } else if (keyword === 'ANY') {
        this.consume();
        if (upper(this.peek()) === 'DEFINED') {
          this.consume();
          if (upper(this.peek()) === 'BY') this.consume();
          if (isIdentifier(this.peek())) this.consume();
        }
        type = { kind: 'any' };
      } else if (keyword === 'BIT' && upper(this.peek(1)) === 'STRING') {
        this.consume();
        this.consume();
        type = { kind: 'bitString' };
      } else if (keyword === 'OCTET' && upper(this.peek(1)) === 'STRING') {
        this.consume();
        this.consume();
        type = { kind: 'octetString' };
      } else if (keyword === 'OBJECT' && upper(this.peek(1)) === 'IDENTIFIER') {
        this.consume();
        this.consume();
        type = { kind: 'objectIdentifier' };
      } else if (keyword === 'RELATIVE-OID' || (keyword === 'RELATIVE' && upper(this.peek(1)) === 'OID')) {
        this.consume();
        if (keyword === 'RELATIVE') this.consume();
        type = { kind: 'relativeOid' };
      } else if (PRIMITIVE_TOKENS[keyword]) {
        this.consume();
        type = { kind: PRIMITIVE_TOKENS[keyword] };
      } else if (isIdentifier(token)) {
        let typeName = this.consume();
        if (this.peek() === '.' && isIdentifier(this.peek(1))) {
          this.consume();
          typeName = `${typeName}.${this.consume()}`;
        }
        type = { kind: 'defined', typeName };
      } else {
        throw this.error(`Unsupported ASN.1 type starting with ${token || 'end of source'}`);
      }

      this.skipTypeDecorations(type);
      return type;
    }

    parseTaggedType(module) {
      this.expect('[');
      let tagClass = 'context';
      const classKeyword = upper(this.peek());
      if (['UNIVERSAL', 'APPLICATION', 'PRIVATE'].includes(classKeyword)) {
        tagClass = classKeyword.toLowerCase();
        this.consume();
      }
      const numberToken = this.consume();
      if (!/^(?:0|[1-9]\d*)$/.test(numberToken || '')) {
        throw this.error(`Tag number must be a non-negative integer, found ${numberToken}`);
      }
      this.expect(']');
      let mode = module.tagDefault === 'implicit' ? 'implicit' : 'explicit';
      if (['EXPLICIT', 'IMPLICIT'].includes(upper(this.peek()))) mode = this.consume().toLowerCase();
      return {
        kind: 'tagged',
        tag: { class: tagClass, number: Number(numberToken), mode },
        type: this.parseType(module)
      };
    }

    parseFields(module, alternatives = false) {
      this.expect('{');
      const fields = [];
      let automaticIndex = 0;

      while (this.index < this.tokens.length && this.peek() !== '}') {
        if (this.peek() === ',') {
          this.consume();
          continue;
        }
        if (this.peek() === '...') {
          this.consume();
          if (this.peek() === ',') this.consume();
          continue;
        }
        if (upper(this.peek()) === 'COMPONENTS' && upper(this.peek(1)) === 'OF') {
          this.consume();
          this.consume();
          this.parseType(module);
          if (this.peek() === ',') this.consume();
          continue;
        }

        const name = this.consume();
        if (!isIdentifier(name)) throw this.error(`Expected a field name, found ${name}`);
        let type = this.parseType(module);
        let optional = false;
        let defaultValue;

        if (upper(this.peek()) === 'OPTIONAL') {
          this.consume();
          optional = true;
        } else if (upper(this.peek()) === 'DEFAULT') {
          this.consume();
          defaultValue = this.collectDefaultValue();
        }

        if (module.tagDefault === 'automatic' && type.kind !== 'tagged') {
          type = {
            kind: 'tagged',
            tag: { class: 'context', number: automaticIndex, mode: 'implicit' },
            type
          };
        }

        fields.push({ name, type, optional: alternatives ? false : optional, defaultValue });
        automaticIndex += 1;
        if (this.peek() === ',') this.consume();
      }
      this.expect('}');
      return fields;
    }

    collectDefaultValue() {
      const collected = [];
      const stack = [];
      while (this.index < this.tokens.length) {
        const token = this.peek();
        if (stack.length === 0 && (token === ',' || token === '}')) break;
        if (['{', '[', '('].includes(token)) stack.push(token);
        if (['}', ']', ')'].includes(token) && stack.length > 0) stack.pop();
        collected.push(this.consume());
      }
      return collected.join(' ') || true;
    }

    skipTypeDecorations(type) {
      while (this.index < this.tokens.length) {
        const keyword = upper(this.peek());
        if (this.peek() === '(') {
          this.skipBalanced('(', ')');
        } else if (keyword === 'SIZE') {
          this.consume();
          if (this.peek() === '(') this.skipBalanced('(', ')');
        } else if (keyword === 'WITH') {
          this.consume();
          if (upper(this.peek()) === 'COMPONENTS') this.consume();
          if (this.peek() === '{') this.skipBalanced('{', '}');
        } else if (['integer', 'enumerated', 'bitString'].includes(type.kind) && this.peek() === '{') {
          this.skipBalanced('{', '}');
        } else {
          break;
        }
      }
    }

    skipLeadingSizeConstraint() {
      if (upper(this.peek()) === 'SIZE') {
        this.consume();
        if (this.peek() === '(') this.skipBalanced('(', ')');
      }
      if (this.peek() === '(') this.skipBalanced('(', ')');
    }

    skipBalanced(open, close) {
      this.expect(open);
      let depth = 1;
      while (this.index < this.tokens.length && depth > 0) {
        const token = this.consume();
        if (token === open) depth += 1;
        if (token === close) depth -= 1;
      }
      if (depth !== 0) throw this.error(`Missing ${close}`);
    }

    skipUnknownStatement() {
      let nesting = 0;
      while (this.index < this.tokens.length) {
        const token = this.consume();
        if (['{', '[', '('].includes(token)) nesting += 1;
        if (['}', ']', ')'].includes(token)) nesting = Math.max(0, nesting - 1);
        if (nesting === 0 && token === ';') return;
        if (nesting === 0 && upper(this.peek()) === 'END') return;
        if (nesting === 0 && isTypeReference(this.peek()) && this.peek(1) === '::=') return;
      }
    }

    findToken(value, start) {
      const expected = upper(value);
      for (let index = start; index < this.tokens.length; index += 1) {
        if (upper(this.tokens[index]) === expected) return index;
      }
      return -1;
    }

    peek(offset = 0) {
      return this.tokens[this.index + offset];
    }

    consume() {
      return this.tokens[this.index++];
    }

    expect(value) {
      const token = this.consume();
      if (upper(token) !== upper(value)) throw this.error(`Expected ${value}, found ${token || 'end of source'}`);
      return token;
    }

    error(message) {
      const nearby = this.tokens.slice(Math.max(0, this.index - 3), this.index + 4).join(' ');
      return new SyntaxError(`${message} near token ${this.index}${nearby ? ` (${nearby})` : ''}`);
    }
  }

  function upper(value) {
    return String(value || '').toUpperCase();
  }

  function isIdentifier(value) {
    return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9-]*$/.test(value);
  }

  function isTypeReference(value) {
    return isIdentifier(value) && /^[A-Z]/.test(value) && ![
      'ANY', 'APPLICATION', 'AUTOMATIC', 'BEGIN', 'BIT', 'BMPSTRING',
      'BOOLEAN', 'BY', 'CHOICE', 'COMPONENTS', 'DEFAULT', 'DEFINED',
      'DEFINITIONS', 'END', 'ENUMERATED', 'EXPLICIT', 'EXPORTS',
      'GENERALIZEDTIME', 'GENERALSTRING', 'GRAPHICSTRING', 'IA5STRING',
      'IDENTIFIER', 'IMPLICIT', 'IMPORTS', 'INTEGER', 'NULL', 'NUMERICSTRING',
      'OBJECT', 'OBJECTDESCRIPTOR', 'OCTET', 'OF', 'OPTIONAL', 'PRINTABLESTRING',
      'PRIVATE', 'RELATIVE-OID', 'SEQUENCE', 'SET', 'SIZE', 'STRING', 'T61STRING',
      'TAGS', 'TELETEXSTRING', 'UNIVERSAL', 'UNIVERSALSTRING', 'UTCTIME',
      'VIDEOTEXSTRING', 'VISIBLESTRING', 'WITH'
    ].includes(upper(value));
  }

  function readTagDefault(headerTokens) {
    const text = headerTokens.map(upper).join(' ');
    if (text.includes('AUTOMATIC TAGS')) return 'automatic';
    if (text.includes('IMPLICIT TAGS')) return 'implicit';
    return 'explicit';
  }

  function parseAsn1Definition(source) {
    const modules = new SchemaParser(source).parseModules();
    if (modules.length !== 1) throw new SyntaxError(`Expected one ASN.1 module, found ${modules.length}`);
    return modules[0];
  }

  function parseAsn1DefinitionCorpus(sources) {
    const sourceList = Array.isArray(sources) ? sources : [sources];
    const modules = sourceList.flatMap((source) => new SchemaParser(source).parseModules());
    return createSchemaCorpus(modules);
  }

  function createSchemaCorpus(input) {
    if (Array.isArray(input)) return { modules: input };
    if (input && Array.isArray(input.modules)) return input;
    if (input && Array.isArray(input.types)) return { modules: [input] };
    throw new TypeError('Schema corpus input must be a module, module array, or corpus');
  }

  function listSchemaTargets(corpusInput) {
    const corpus = createSchemaCorpus(corpusInput);
    return corpus.modules.flatMap((module) => module.types.map((definition) => ({ module, definition })));
  }

  function getNodeTagName(node) {
    if (node.tagName) return node.tagName;
    if (node.tagClass === 'universal') return UNIVERSAL_TAG_NAMES[node.tagNumber] || `UNIVERSAL ${node.tagNumber}`;
    return `${String(node.tagClass).toUpperCase()} ${node.tagNumber}`;
  }

  function describeNodeTag(node) {
    return `${node.tagClass}:${node.tagNumber}:${node.constructed ? 'constructed' : 'primitive'}`;
  }

  function universalTagForPrimitive(kind) {
    return PRIMITIVE_TAGS[kind];
  }

  function extractDerFeatures(node) {
    const children = node.children || [];
    return {
      tagClass: node.tagClass,
      tagNumber: node.tagNumber,
      constructed: node.constructed,
      tagName: getNodeTagName(node),
      childCount: children.length,
      childTagSequence: children.map(describeNodeTag),
      oidValues: collectNodeValues(node, 'oid'),
      oidNames: collectNodeValues(node, 'oidName'),
      primitiveValueKind: inferPrimitiveValueKind(node),
      valueLength: node.valueBytes?.length
    };
  }

  function collectNodeValues(node, property) {
    const own = node[property] ? [node[property]] : [];
    return [...own, ...(node.children || []).flatMap((child) => collectNodeValues(child, property))];
  }

  function inferPrimitiveValueKind(node) {
    if (node.constructed || node.tagClass !== 'universal') return undefined;
    return Object.keys(PRIMITIVE_TAGS).find((kind) => PRIMITIVE_TAGS[kind] === node.tagNumber);
  }

  function clampScore(score) {
    if (Number.isNaN(score)) return 0;
    return Math.max(0, Math.min(1, Number(Number(score).toFixed(4))));
  }

  function confidenceFromScore(score) {
    if (score >= 0.8) return 'high';
    if (score >= 0.5) return 'medium';
    return 'low';
  }

  function matchType(node, type, schema, schemaPath, nodePath = '$', corpusInput) {
    if (!node || !type || !schema) throw new TypeError('matchType requires a node, schema type, and schema module');
    const corpus = corpusInput ? createSchemaCorpus(corpusInput) : createSchemaCorpus(schema);
    const state = createMatchState(schema, corpus);
    const score = matchTypeInternal(node, type, state, schemaPath, nodePath, new Set());
    return {
      score: clampScore(score),
      possible: score > 0,
      evidence: state.evidence,
      diagnostics: state.diagnostics,
      ambiguities: uniqueStrings(state.ambiguities),
      matchedPaths: uniqueMatchedPaths(state.matchedPaths)
    };
  }

  function matchTypeInternal(node, type, state, schemaPath, nodePath, resolving) {
    if (type.kind === 'defined') {
      const key = `${state.schema.name}.${type.typeName}`;
      if (resolving.has(key)) {
        addDiagnostic(state, 'warning', schemaPath, `Circular type reference ${type.typeName} cannot be expanded further.`);
        return 0.35;
      }
      const resolved = resolveDefinedType(state.schema, state.corpus, type.typeName);
      if (!resolved) {
        addDiagnostic(state, 'warning', schemaPath, `Defined type ${type.typeName} is not available in the local corpus.`);
        return 0.15;
      }
      if (resolved.ambiguous) state.ambiguities.push(`Defined type ${type.typeName} exists in multiple modules; ${resolved.module.name} was selected deterministically.`);
      const nextResolving = new Set(resolving);
      nextResolving.add(key);
      const previousSchema = state.schema;
      state.schema = resolved.module;
      const score = matchTypeInternal(node, resolved.definition.type, state, `${schemaPath}.${type.typeName}`, nodePath, nextResolving);
      state.schema = previousSchema;
      return score;
    }

    if (type.kind === 'any') {
      addEvidence(state, nodePath, 'Node is accepted by ANY.');
      addMatchedPath(state, nodePath, schemaPath);
      return 1;
    }
    if (type.kind === 'tagged') return matchTagged(node, type, state, schemaPath, nodePath, resolving);
    if (type.kind === 'sequence') return matchSequence(node, type.fields, state, schemaPath, nodePath, 16, 'SEQUENCE', resolving);
    if (type.kind === 'set') return matchSet(node, type.fields, state, schemaPath, nodePath, resolving);
    if (type.kind === 'choice') return matchChoice(node, type.alternatives, state, schemaPath, nodePath, resolving);
    if (type.kind === 'sequenceOf') return matchCollection(node, type.elementType, state, schemaPath, nodePath, 16, 'SEQUENCE OF', resolving);
    if (type.kind === 'setOf') return matchCollection(node, type.elementType, state, schemaPath, nodePath, 17, 'SET OF', resolving);
    return matchPrimitive(node, type.kind, state, schemaPath, nodePath);
  }

  function matchPrimitive(node, kind, state, schemaPath, nodePath) {
    const expectedTag = universalTagForPrimitive(kind);
    if (expectedTag === undefined) {
      addDiagnostic(state, 'warning', schemaPath, `Primitive type ${kind} is not supported by the current matcher.`);
      return 0.2;
    }
    if (node.tagClass !== 'universal' || node.tagNumber !== expectedTag) {
      addDiagnostic(state, 'error', nodePath, `Expected ${kind}, found ${describeFound(node)}.`);
      return 0;
    }
    if (kind === 'objectIdentifier' && node.oid) {
      addEvidence(state, nodePath, `Node matches objectIdentifier with value ${node.oid}.`);
      if (node.oidName) addEvidence(state, nodePath, `OID ${node.oid} resolves to ${node.oidName}.`);
    } else {
      addEvidence(state, nodePath, `Node matches ${kind}.`);
    }
    addMatchedPath(state, nodePath, schemaPath);
    return node.constructed ? 0.7 : 1;
  }

  function matchTagged(node, type, state, schemaPath, nodePath, resolving) {
    const tagClass = type.tag.class || 'context';
    if (node.tagClass !== tagClass || node.tagNumber !== type.tag.number) {
      addDiagnostic(state, 'error', nodePath, `Expected ${tagClass} tag [${type.tag.number}], found ${describeFound(node)}.`);
      return 0;
    }
    addEvidence(state, nodePath, `${capitalize(tagClass)} tag [${type.tag.number}] matches ${type.tag.mode} tagging.`);
    addMatchedPath(state, nodePath, schemaPath);
    if (type.tag.mode === 'explicit') {
      const children = node.children || [];
      if (children.length !== 1) {
        addDiagnostic(state, children.length === 0 ? 'error' : 'warning', nodePath, `Expected one explicitly tagged child, found ${children.length}.`);
        if (children.length === 0) return 0.45;
      }
      return 0.25 + 0.75 * matchTypeInternal(children[0], type.type, state, `${schemaPath}.[${type.tag.number}]`, `${nodePath}.0`, resolving);
    }
    const expectedUniversalTag = getExpectedUniversalTag(type.type, state.schema, state.corpus, new Set());
    if (expectedUniversalTag === undefined) {
      state.ambiguities.push(`Implicit tag ${schemaPath} matched [${type.tag.number}], but the underlying universal tag could not be inferred.`);
      return 0.65;
    }
    const implicitNode = { ...node, tagClass: 'universal', tagNumber: expectedUniversalTag };
    return 0.25 + 0.75 * matchTypeInternal(implicitNode, type.type, state, schemaPath, nodePath, resolving);
  }

  function matchSequence(node, fields, state, schemaPath, nodePath, expectedTag, label, resolving) {
    if (node.tagClass !== 'universal' || node.tagNumber !== expectedTag || !node.constructed) {
      addDiagnostic(state, 'error', nodePath, `Expected ${label}, found ${describeFound(node)}.`);
      return 0;
    }

    const children = node.children || [];
    let childIndex = 0;
    let totalScore = 0;
    let scoreSlots = 0;
    addEvidence(state, nodePath, `Root node matches ${label}.`);
    addMatchedPath(state, nodePath, schemaPath);

    for (const field of fields) {
      const child = children[childIndex];
      if (!child) {
        if (field.optional || field.defaultValue !== undefined) {
          addAllowedAbsentField(state, field, schemaPath, nodePath);
          totalScore += 1;
          scoreSlots += 1;
          continue;
        }
        addDiagnostic(state, 'error', `${schemaPath}.${field.name}`, `Required field ${field.name} is missing.`);
        scoreSlots += 1;
        continue;
      }

      const outcome = matchField(children, childIndex, field, state, schemaPath, nodePath, resolving);
      if (outcome.score === 0 && (field.optional || field.defaultValue !== undefined)) {
        addAllowedAbsentField(state, field, schemaPath, nodePath);
        totalScore += 1;
        scoreSlots += 1;
        continue;
      }
      if (outcome.score === 0) mergeBranchState(state, outcome.branchState, true);
      totalScore += outcome.score;
      scoreSlots += 1;
      childIndex = outcome.nextIndex;
    }

    if (childIndex < children.length) {
      addDiagnostic(state, 'warning', nodePath, `${children.length - childIndex} unexpected child node(s) remain after matching ${label}.`);
    }
    const fieldScore = scoreSlots === 0 ? 0.85 : totalScore / scoreSlots;
    return (0.25 + 0.75 * fieldScore) * (childIndex < children.length ? 0.85 : 1);
  }

  function matchField(children, childIndex, field, state, schemaPath, nodePath, resolving) {
    const child = children[childIndex];
    const fieldSchemaPath = `${schemaPath}.${field.name}`;
    const fieldNodePath = `${nodePath}.${childIndex}`;
    const branchState = createMatchState(state.schema, state.corpus);
    const score = matchTypeInternal(child, field.type, branchState, fieldSchemaPath, fieldNodePath, resolving);
    if (score > 0) {
      mergeBranchState(state, branchState);
      addEvidence(state, fieldNodePath, `Field ${field.name} is compatible with the child node.`);
      return { nextIndex: childIndex + 1, score, branchState };
    }
    return { nextIndex: childIndex, score, branchState };
  }

  function matchSet(node, fields, state, schemaPath, nodePath, resolving) {
    if (node.tagClass !== 'universal' || node.tagNumber !== 17 || !node.constructed) {
      addDiagnostic(state, 'error', nodePath, `Expected SET, found ${describeFound(node)}.`);
      return 0;
    }
    const children = node.children || [];
    const unusedChildIndexes = new Set(children.map((_child, index) => index));
    let totalScore = 0;
    let scoreSlots = 0;
    addEvidence(state, nodePath, 'Root node matches SET.');
    addMatchedPath(state, nodePath, schemaPath);

    for (const field of fields) {
      let bestMatch;
      for (const childIndex of unusedChildIndexes) {
        const branchState = createMatchState(state.schema, state.corpus);
        const score = matchTypeInternal(children[childIndex], field.type, branchState, `${schemaPath}.${field.name}`, `${nodePath}.${childIndex}`, resolving);
        if (score > 0 && (!bestMatch || score > bestMatch.score)) bestMatch = { childIndex, branchState, score };
      }
      if (bestMatch) {
        unusedChildIndexes.delete(bestMatch.childIndex);
        mergeBranchState(state, bestMatch.branchState);
        addEvidence(state, `${nodePath}.${bestMatch.childIndex}`, `SET field ${field.name} is compatible with this child node.`);
        totalScore += bestMatch.score;
        scoreSlots += 1;
      } else if (field.optional || field.defaultValue !== undefined) {
        addAllowedAbsentField(state, field, schemaPath, nodePath, 'SET field');
        totalScore += 1;
        scoreSlots += 1;
      } else {
        addDiagnostic(state, 'error', `${schemaPath}.${field.name}`, `Required SET field ${field.name} is missing.`);
        scoreSlots += 1;
      }
    }

    if (unusedChildIndexes.size > 0) addDiagnostic(state, 'warning', nodePath, `${unusedChildIndexes.size} unexpected child node(s) remain after matching SET.`);
    const fieldScore = scoreSlots === 0 ? 0.85 : totalScore / scoreSlots;
    return (0.25 + 0.75 * fieldScore) * (unusedChildIndexes.size > 0 ? 0.85 : 1);
  }

  function addAllowedAbsentField(state, field, schemaPath, nodePath, label = 'Field') {
    addEvidence(state, nodePath, `${label} ${field.name} is absent and allowed by OPTIONAL or DEFAULT.`);
    addDiagnostic(state, 'info', `${schemaPath}.${field.name}`, `${label} ${field.name} is absent and allowed by OPTIONAL or DEFAULT.`);
  }

  function matchChoice(node, alternatives, state, schemaPath, nodePath, resolving) {
    const scored = alternatives
      .map((alternative) => {
        const branchState = createMatchState(state.schema, state.corpus);
        const score = matchTypeInternal(node, alternative.type, branchState, `${schemaPath}.${alternative.name}`, nodePath, resolving);
        return { alternative, branchState, score };
      })
      .sort((left, right) => right.score - left.score || left.alternative.name.localeCompare(right.alternative.name));
    const best = scored[0];
    if (!best || best.score === 0) {
      addDiagnostic(state, 'error', nodePath, `No CHOICE alternative matched ${schemaPath}.`);
      return 0;
    }
    mergeBranchState(state, best.branchState);
    addEvidence(state, nodePath, `CHOICE alternative ${best.alternative.name} is the strongest match.`);
    const tied = scored.filter((item) => item !== best && Math.abs(item.score - best.score) < 0.05 && item.score > 0);
    if (tied.length > 0) state.ambiguities.push(`CHOICE ${schemaPath} has similarly scored alternatives: ${tied.map((item) => item.alternative.name).join(', ')}.`);
    return best.score;
  }

  function matchCollection(node, elementType, state, schemaPath, nodePath, expectedTag, label, resolving) {
    if (node.tagClass !== 'universal' || node.tagNumber !== expectedTag || !node.constructed) {
      addDiagnostic(state, 'error', nodePath, `Expected ${label}, found ${describeFound(node)}.`);
      return 0;
    }
    const children = node.children || [];
    addEvidence(state, nodePath, `Node matches ${label} container.`);
    addMatchedPath(state, nodePath, schemaPath);
    if (children.length === 0) return 0.85;
    const childScores = children.map((child, index) => matchTypeInternal(child, elementType, state, `${schemaPath}[]`, `${nodePath}.${index}`, resolving));
    return childScores.reduce((sum, score) => sum + score, 0) / childScores.length;
  }

  function resolveDefinedType(schema, corpus, typeName) {
    if (typeName.includes('.')) {
      const separator = typeName.indexOf('.');
      const moduleName = typeName.slice(0, separator);
      const localName = typeName.slice(separator + 1);
      const qualifiedModule = corpus.modules.find((module) => module.name === moduleName);
      const qualifiedDefinition = qualifiedModule?.types.find((definition) => definition.name === localName);
      return qualifiedDefinition
        ? { module: qualifiedModule, definition: qualifiedDefinition, ambiguous: false }
        : undefined;
    }
    const local = schema.types.find((definition) => definition.name === typeName);
    if (local) return { module: schema, definition: local, ambiguous: false };
    const matches = listSchemaTargets(corpus).filter(({ definition }) => definition.name === typeName);
    if (matches.length === 0) return undefined;
    matches.sort((left, right) => left.module.name.localeCompare(right.module.name));
    return { ...matches[0], ambiguous: matches.length > 1 };
  }

  function getExpectedUniversalTag(type, schema, corpus, resolving) {
    if (type.kind === 'defined') {
      const key = `${schema.name}.${type.typeName}`;
      if (resolving.has(key)) return undefined;
      const resolved = resolveDefinedType(schema, corpus, type.typeName);
      if (!resolved) return undefined;
      const next = new Set(resolving);
      next.add(key);
      return getExpectedUniversalTag(resolved.definition.type, resolved.module, corpus, next);
    }
    if (type.kind === 'tagged') return undefined;
    if (type.kind === 'sequence' || type.kind === 'sequenceOf') return 16;
    if (type.kind === 'set' || type.kind === 'setOf') return 17;
    if (type.kind === 'choice' || type.kind === 'any') return undefined;
    return universalTagForPrimitive(type.kind);
  }

  function createMatchState(schema, corpus) {
    return { schema, corpus, evidence: [], diagnostics: [], ambiguities: [], matchedPaths: [] };
  }

  function addEvidence(state, path, message) {
    state.evidence.push({ path, message });
  }

  function addDiagnostic(state, severity, path, message) {
    state.diagnostics.push({ severity, path, message });
  }

  function addMatchedPath(state, nodePath, schemaPath) {
    state.matchedPaths.push({ nodePath, schemaPath });
  }

  function mergeBranchState(state, branchState, includeErrors = false) {
    state.evidence.push(...branchState.evidence);
    state.diagnostics.push(...branchState.diagnostics.filter((diagnostic) => includeErrors || diagnostic.severity !== 'error'));
    state.ambiguities.push(...branchState.ambiguities);
    state.matchedPaths.push(...branchState.matchedPaths);
  }

  function describeFound(node) {
    return `${node.tagClass} tag ${node.tagNumber}`;
  }

  function capitalize(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function uniqueStrings(values) {
    return [...new Set(values)];
  }

  function uniqueMatchedPaths(paths) {
    const seen = new Set();
    return paths.filter((path) => {
      const key = `${path.nodePath}\u0000${path.schemaPath}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function findAsn1Candidates(node, options) {
    if (!options || !options.schemaCorpus) throw new TypeError('findAsn1Candidates requires options.schemaCorpus');
    const corpus = createSchemaCorpus(options.schemaCorpus);
    const maxResults = options.maxResults ?? 20;
    const minScore = options.minScore ?? Number.MIN_VALUE;
    return listSchemaTargets(corpus)
      .filter((target) => isIncludedTarget(target, options))
      .map(({ module, definition }) => {
        const result = matchType(node, definition.type, module, definition.name, '$', corpus);
        const semantic = applySemanticCandidateConstraints(node, module.name, definition.name, result.score);
        const score = clampScore(semantic.score);
        return {
          typeName: definition.name,
          moduleName: module.name,
          score,
          confidence: confidenceFromScore(score),
          evidence: [...result.evidence.map((item) => item.message), ...semantic.evidence],
          diagnostics: [...result.diagnostics, ...semantic.diagnostics],
          ambiguities: uniqueStrings([...result.ambiguities, ...semantic.ambiguities]),
          matchedPaths: result.matchedPaths
        };
      })
      .filter((candidate) => candidate.score > 0 && candidate.score >= minScore)
      .sort((left, right) => right.score - left.score || left.typeName.localeCompare(right.typeName) || left.moduleName.localeCompare(right.moduleName))
      .slice(0, Math.max(0, maxResults));
  }

  function isIncludedTarget(target, options) {
    const includeTypes = options.includeTypes ? new Set(options.includeTypes) : undefined;
    const excludeTypes = options.excludeTypes ? new Set(options.excludeTypes) : undefined;
    const names = [target.definition.name, `${target.module.name}.${target.definition.name}`];
    if (includeTypes && !names.some((name) => includeTypes.has(name))) return false;
    if (excludeTypes && names.some((name) => excludeTypes.has(name))) return false;
    return true;
  }

  function applySemanticCandidateConstraints(node, moduleName, typeName, score) {
    const semantic = { score, evidence: [], diagnostics: [], ambiguities: [] };
    if (moduleName !== 'PkiComponents') return semantic;
    if (typeName === 'RSAPublicKey' && !isRfc8017RsaPublicKey(node)) {
      semantic.score = 0;
      return semantic;
    }

    const cmsSignal = getCmsContentInfoSignal(node);
    if (!cmsSignal) return semantic;
    if (typeName === 'ContentInfo') {
      semantic.evidence.push(`CMS content-type OID ${cmsSignal.oid} followed by [0] EXPLICIT content strongly supports ContentInfo.`);
    } else if (typeName === 'AlgorithmIdentifier') {
      semantic.score *= 0.75;
      semantic.diagnostics.push({
        severity: 'info',
        path: '$',
        message: `CMS content-type OID ${cmsSignal.oid} followed by [0] EXPLICIT content favors ContentInfo over AlgorithmIdentifier.`
      });
      semantic.ambiguities.push('The root is structurally compatible with AlgorithmIdentifier, but its CMS OID and explicit content are stronger ContentInfo evidence.');
    }
    return semantic;
  }

  function getCmsContentInfoSignal(node) {
    const children = node.children || [];
    const oid = children[0]?.oid;
    const content = children[1];
    if (node.tagClass !== 'universal' || node.tagNumber !== 16 || !node.constructed) return undefined;
    if (children.length !== 2 || !isCmsContentTypeOid(oid)) return undefined;
    if (content.tagClass !== 'context' || content.tagNumber !== 0 || !content.constructed) return undefined;
    return { oid };
  }

  function isCmsContentTypeOid(oid) {
    return typeof oid === 'string'
      && (oid.startsWith('1.2.840.113549.1.7.') || oid.startsWith('1.2.840.113549.1.9.16.1.'));
  }

  function isRfc8017RsaPublicKey(node) {
    const children = node.children || [];
    return node.tagClass === 'universal'
      && node.tagNumber === 16
      && node.constructed
      && children.length === 2
      && children.every(isPositiveDerInteger);
  }

  function isPositiveDerInteger(node) {
    if (node.tagClass !== 'universal' || node.tagNumber !== 2 || node.constructed) return false;
    if (!node.valueBytes || node.valueBytes.length === 0) return false;
    return (node.valueBytes[0] & 0x80) === 0 && node.valueBytes.some((byte) => byte !== 0);
  }

  function createAnnotatedTree(node, candidate) {
    return [annotateNode(node, '$', candidate)];
  }

  function annotateNode(node, path, candidate) {
    const match = candidate?.matchedPaths.find((matchedPath) => matchedPath.nodePath === path);
    const annotation = createSchemaAnnotation(match?.schemaPath, candidate?.typeName);
    return {
      id: node.id,
      tagName: getNodeTagName(node),
      ...annotation,
      schemaPath: match?.schemaPath,
      start: node.start,
      end: node.end,
      children: (node.children || []).map((child, index) => annotateNode(child, `${path}.${index}`, candidate))
    };
  }

  function createSchemaAnnotation(schemaPath, rootType) {
    if (!schemaPath) return {};
    const segments = schemaPath
      .split('.')
      .map((segment) => segment.replace(/\[\]$/, ''))
      .filter((segment) => segment.length > 0 && !/^\[\d+\]$/.test(segment));
    const fieldName = [...segments].reverse().find((segment) => /^[a-z]/.test(segment));
    const asn1Type = [...segments].reverse().find((segment) => segment !== fieldName && segment !== rootType && /^[A-Z]/.test(segment))
      || (segments.length === 1 ? segments[0] : undefined);
    return {
      ...(asn1Type ? { asn1Type } : {}),
      ...(fieldName ? { fieldName } : {})
    };
  }

  function identifyAsn1Document(node, options) {
    const candidates = findAsn1Candidates(node, options);
    return candidates.map((candidate) => ({
      rootType: candidate.typeName,
      moduleName: candidate.moduleName,
      score: candidate.score,
      confidence: candidate.confidence,
      evidence: candidate.evidence,
      diagnostics: candidate.diagnostics,
      annotatedTree: createAnnotatedTree(node, candidate),
      alternatives: candidates.filter((alternative) => alternative !== candidate)
    }));
  }

  const pkiComponentDefinition = `
PkiComponents DEFINITIONS EXPLICIT TAGS ::= BEGIN
  AlgorithmIdentifier ::= SEQUENCE {
    algorithm OBJECT IDENTIFIER,
    parameters ANY OPTIONAL
  }

  AttributeTypeAndValue ::= SEQUENCE {
    type OBJECT IDENTIFIER,
    value ANY
  }

  DirectoryString ::= CHOICE {
    teletexString TeletexString,
    printableString PrintableString,
    universalString UniversalString,
    utf8String UTF8String,
    bmpString BMPString
  }

  RelativeDistinguishedName ::= SET OF AttributeTypeAndValue
  RDNSequence ::= SEQUENCE OF RelativeDistinguishedName
  Name ::= RDNSequence

  Time ::= CHOICE {
    utcTime UTCTime,
    generalTime GeneralizedTime
  }

  Validity ::= SEQUENCE {
    notBefore Time,
    notAfter Time
  }

  SubjectPublicKeyInfo ::= SEQUENCE {
    algorithm AlgorithmIdentifier,
    subjectPublicKey BIT STRING
  }

  RSAPublicKey ::= SEQUENCE {
    modulus INTEGER,
    publicExponent INTEGER
  }

  DSA-Sig-Value ::= SEQUENCE { r INTEGER, s INTEGER }
  ECDSA-Sig-Value ::= SEQUENCE { r INTEGER, s INTEGER }
  SignatureValue ::= BIT STRING

  Extension ::= SEQUENCE {
    extnID OBJECT IDENTIFIER,
    critical BOOLEAN DEFAULT FALSE,
    extnValue OCTET STRING
  }
  Extensions ::= SEQUENCE OF Extension

  Version ::= INTEGER
  CertificateSerialNumber ::= INTEGER
  UniqueIdentifier ::= BIT STRING

  TBSCertificate ::= SEQUENCE {
    version [0] EXPLICIT Version DEFAULT v1,
    serialNumber CertificateSerialNumber,
    signature AlgorithmIdentifier,
    issuer Name,
    validity Validity,
    subject Name,
    subjectPublicKeyInfo SubjectPublicKeyInfo,
    issuerUniqueID [1] IMPLICIT UniqueIdentifier OPTIONAL,
    subjectUniqueID [2] IMPLICIT UniqueIdentifier OPTIONAL,
    extensions [3] EXPLICIT Extensions OPTIONAL
  }

  Certificate ::= SEQUENCE {
    tbsCertificate TBSCertificate,
    signatureAlgorithm AlgorithmIdentifier,
    signatureValue SignatureValue
  }

  Attribute ::= SEQUENCE {
    type OBJECT IDENTIFIER,
    values SET OF ANY
  }

  CertificationRequestInfo ::= SEQUENCE {
    version INTEGER,
    subject Name,
    subjectPKInfo SubjectPublicKeyInfo,
    attributes [0] IMPLICIT SET OF Attribute
  }

  CertificationRequest ::= SEQUENCE {
    certificationRequestInfo CertificationRequestInfo,
    signatureAlgorithm AlgorithmIdentifier,
    signature SignatureValue
  }

  PrivateKeyInfo ::= SEQUENCE {
    version INTEGER,
    privateKeyAlgorithm AlgorithmIdentifier,
    privateKey OCTET STRING,
    attributes [0] IMPLICIT SET OF Attribute OPTIONAL
  }

  ContentInfo ::= SEQUENCE {
    contentType OBJECT IDENTIFIER,
    content [0] EXPLICIT ANY OPTIONAL
  }
END
`;

  let cachedPkiComponentCorpus;

  function createPkiComponentCorpus() {
    if (!cachedPkiComponentCorpus) cachedPkiComponentCorpus = parseAsn1DefinitionCorpus(pkiComponentDefinition);
    return cachedPkiComponentCorpus;
  }

  const pkiProfileTypeNames = Object.freeze({
    components: Object.freeze([
      'AlgorithmIdentifier', 'AttributeTypeAndValue', 'DirectoryString',
      'DSA-Sig-Value', 'ECDSA-Sig-Value', 'Extension', 'Extensions', 'Name',
      'RelativeDistinguishedName', 'RDNSequence', 'RSAPublicKey',
      'SignatureValue', 'SubjectPublicKeyInfo', 'Time', 'Validity'
    ]),
    x509: Object.freeze([
      'Certificate', 'TBSCertificate', 'Version', 'CertificateSerialNumber',
      'AlgorithmIdentifier', 'DSA-Sig-Value', 'ECDSA-Sig-Value', 'Name',
      'Validity', 'RSAPublicKey', 'SignatureValue', 'SubjectPublicKeyInfo',
      'Extension', 'Extensions'
    ]),
    pkcs10: Object.freeze([
      'CertificationRequest', 'CertificationRequestInfo',
      'AlgorithmIdentifier', 'DSA-Sig-Value', 'ECDSA-Sig-Value', 'Name',
      'RSAPublicKey', 'SignatureValue', 'SubjectPublicKeyInfo',
      'AttributeTypeAndValue', 'Attribute'
    ]),
    pkcs8: Object.freeze([
      'PrivateKeyInfo', 'AlgorithmIdentifier', 'AttributeTypeAndValue', 'Attribute'
    ]),
    cms: Object.freeze(['ContentInfo', 'AlgorithmIdentifier'])
  });

  function getPkiProfileTypeNames(profiles) {
    const profileList = Array.isArray(profiles) ? profiles : [profiles];
    for (const profile of profileList) {
      if (!pkiProfileTypeNames[profile]) throw new RangeError(`Unknown PKI profile: ${profile}`);
    }
    return uniqueStrings(profileList.flatMap((profile) => pkiProfileTypeNames[profile]));
  }

  async function createCandidateReport(input, options = {}) {
    const nodes = await parseInputToTlvNodes(input, options.parseOptions || {});
    return createCandidateReportFromNodes(nodes, options);
  }

  function createCandidateReportFromNodes(nodes, options = {}) {
    const schemaCorpus = options.schemaCorpus || createPkiComponentCorpus();
    const candidateOptions = {
      schemaCorpus,
      maxResults: options.maxResults ?? 10,
      minScore: options.minScore,
      includeTypes: options.includeTypes,
      excludeTypes: options.excludeTypes,
      context: options.context
    };
    const rootNodes = Array.isArray(nodes) ? nodes : [nodes];
    return {
      roots: rootNodes.map((node, index) => {
        const matchReport = createNodeMatchReport(node, candidateOptions);
        const signatureValuePaths = collectSemanticPaths(matchReport.candidates, 'signature');
        const subjectPublicKeyPaths = collectSemanticPaths(matchReport.candidates, 'subjectPublicKey');
        return {
          index,
          ...(options.includeNodes ? { node } : {}),
          ...matchReport,
          hypotheses: identifyAsn1Document(node, candidateOptions),
          ...(options.includeSubtrees ? {
            subtrees: createSubtreeReports(node, candidateOptions, options, signatureValuePaths, subjectPublicKeyPaths)
          } : {})
        };
      })
    };
  }

  function createNodeMatchReport(node, candidateOptions) {
    const candidates = findAsn1Candidates(node, candidateOptions);
    const diagnostics = uniqueDiagnostics(candidates.flatMap((candidate) => candidate.diagnostics));
    const ambiguities = uniqueStrings(candidates.flatMap((candidate) => candidate.ambiguities));
    return {
      features: extractDerFeatures(node),
      summary: createSummary(candidates, diagnostics, ambiguities),
      candidates,
      diagnostics,
      ambiguities
    };
  }

  function collectSemanticPaths(candidates, kind) {
    const paths = new Set();
    for (const candidate of candidates) {
      if (candidate.score < 0.8) continue;
      for (const matchedPath of candidate.matchedPaths) {
        if (kind === 'signature' && /\.(?:signatureValue|signature)(?:\.|$)/.test(matchedPath.schemaPath)) paths.add(matchedPath.nodePath);
        if (kind === 'subjectPublicKey' && matchedPath.schemaPath.endsWith('.subjectPublicKey')) paths.add(matchedPath.nodePath);
      }
    }
    return paths;
  }

  function createSubtreeReports(node, candidateOptions, options, signatureValuePaths, subjectPublicKeyPaths) {
    const maxDepth = options.maxSubtreeDepth ?? 3;
    const maxReports = options.maxSubtreeReports ?? 20;
    const reports = [];
    visitSubtrees(node, '$', 0, maxDepth, maxReports, reports, (child, path) => {
      const report = filterContextualSubtreeCandidates({
        path,
        ...(options.includeNodes ? { node: child } : {}),
        ...createNodeMatchReport(child, candidateOptions)
      }, signatureValuePaths, subjectPublicKeyPaths);
      return options.includeEmptySubtrees || report.candidates.length > 0 ? report : undefined;
    });
    return reports;
  }

  function filterContextualSubtreeCandidates(report, signatureValuePaths, subjectPublicKeyPaths) {
    if (signatureValuePaths.has(report.path)) return report;
    const inSignatureValue = isDescendantOfAnyPath(report.path, signatureValuePaths);
    const inSubjectPublicKey = isDescendantOfAnyPath(report.path, subjectPublicKeyPaths);
    const integerPairSignatureTypes = new Set(['DSA-Sig-Value', 'ECDSA-Sig-Value']);
    const candidates = report.candidates.filter((candidate) => candidate.typeName !== 'SignatureValue'
      && !(inSignatureValue && candidate.typeName === 'RSAPublicKey')
      && !(inSubjectPublicKey && integerPairSignatureTypes.has(candidate.typeName)));
    if (candidates.length === report.candidates.length) return report;
    const diagnostics = uniqueDiagnostics(candidates.flatMap((candidate) => candidate.diagnostics));
    const ambiguities = uniqueStrings(candidates.flatMap((candidate) => candidate.ambiguities));
    return { ...report, candidates, diagnostics, ambiguities, summary: createSummary(candidates, diagnostics, ambiguities) };
  }

  function isDescendantOfAnyPath(path, ancestors) {
    for (const ancestor of ancestors) {
      if (path.startsWith(`${ancestor}.`)) return true;
    }
    return false;
  }

  function visitSubtrees(node, path, depth, maxDepth, maxReports, reports, createReport) {
    if (depth >= maxDepth || reports.length >= maxReports) return;
    for (const [index, child] of (node.children || []).entries()) {
      if (reports.length >= maxReports) return;
      const childPath = `${path}.${index}`;
      const report = createReport(child, childPath);
      if (report) reports.push(report);
      visitSubtrees(child, childPath, depth + 1, maxDepth, maxReports, reports, createReport);
    }
  }

  function createSummary(candidates, diagnostics, ambiguities) {
    const best = candidates[0];
    return {
      candidateCount: candidates.length,
      ...(best ? {
        bestCandidate: {
          typeName: best.typeName,
          moduleName: best.moduleName,
          score: best.score,
          confidence: best.confidence
        }
      } : {}),
      diagnosticCounts: countDiagnostics(diagnostics),
      ambiguityCount: ambiguities.length
    };
  }

  function countDiagnostics(diagnostics) {
    return diagnostics.reduce((counts, diagnostic) => {
      counts[diagnostic.severity] += 1;
      return counts;
    }, { info: 0, warning: 0, error: 0 });
  }

  function uniqueDiagnostics(diagnostics) {
    const seen = new Set();
    return diagnostics.filter((diagnostic) => {
      const key = `${diagnostic.severity}\u0000${diagnostic.path}\u0000${diagnostic.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async function createPkiCandidateReport(input, options = {}) {
    const reportOptions = createPkiReportOptions(options);
    return createCandidateReport(input, reportOptions);
  }

  function createPkiCandidateReportFromNodes(nodes, options = {}) {
    return createCandidateReportFromNodes(nodes, createPkiReportOptions(options));
  }

  function createPkiReportOptions(options) {
    const profiles = options.profiles || ['components', 'x509', 'pkcs10', 'pkcs8', 'cms'];
    const profileTypes = getPkiProfileTypeNames(profiles);
    const includeTypes = options.includeTypes
      ? options.includeTypes.filter((name) => profileTypes.includes(name) || profileTypes.some((profileName) => name.endsWith(`.${profileName}`)))
      : profileTypes;
    return {
      ...options,
      schemaCorpus: options.schemaCorpus || createPkiComponentCorpus(),
      includeTypes
    };
  }

  return Object.freeze({
    VERSION,
    TAG_CLASS_NAMES,
    UNIVERSAL_TAG_NAMES,
    oidResolver,
    parseInput,
    parseInputToTlvNodes,
    derEditorNodeToTlvNode,
    parseAsn1Definition,
    parseAsn1DefinitionCorpus,
    createSchemaCorpus,
    listSchemaTargets,
    getNodeTagName,
    describeNodeTag,
    universalTagForPrimitive,
    extractDerFeatures,
    clampScore,
    confidenceFromScore,
    matchType,
    findAsn1Candidates,
    createAnnotatedTree,
    identifyAsn1Document,
    pkiComponentDefinition,
    createPkiComponentCorpus,
    pkiProfileTypeNames,
    getPkiProfileTypeNames,
    createCandidateReport,
    createCandidateReportFromNodes,
    createPkiCandidateReport,
    createPkiCandidateReportFromNodes
  });
});
