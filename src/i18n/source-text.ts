import ts from "typescript";

const root = process.cwd().replaceAll("\\", "/");

/** Attributes a person reads or hears. */
const spokenAttributes = new Set([
  "alt",
  "aria-label",
  "aria-roledescription",
  "aria-valuetext",
  "hint",
  "label",
  "note",
  "placeholder",
  "title",
]);

function program(): ts.Program {
  const config = ts.readConfigFile(`${root}/tsconfig.json`, (path) => ts.sys.readFile(path));
  const { options, fileNames } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  return ts.createProgram(fileNames, options);
}

/** The interface itself, without the wording, the tests and the browser demo. */
function interfaceFiles(from: ts.Program): ts.SourceFile[] {
  return from
    .getSourceFiles()
    .filter(
      ({ fileName }) =>
        fileName.startsWith(`${root}/src/`) &&
        !/\/i18n\/|\/test\/|\.test\.tsx?$|\/lib\/demo[^/]*$|\.d\.ts$/u.test(fileName),
    );
}

export interface SourceText {
  /** Entries of the English catalogue that no component reads. */
  unused: string[];
  /** Sentences written into the interface instead of the catalogue. */
  hardCoded: string[];
}

/** Reads the interface's source the way the compiler does. */
export function readSourceText(): SourceText {
  const compiled = program();
  const checker = compiled.getTypeChecker();
  const catalogue = compiled.getSourceFile(`${root}/src/i18n/en.ts`);
  if (!catalogue) throw new Error("The English catalogue is missing.");

  const entries = new Map<ts.Node, string>();
  const collect = (node: ts.ObjectLiteralExpression, path: string): void => {
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const name = `${path}${property.name.getText().replaceAll('"', "")}`;
      if (ts.isObjectLiteralExpression(property.initializer)) {
        collect(property.initializer, `${name}.`);
      } else entries.set(property, name);
    }
  };
  ts.forEachChild(catalogue, function find(node) {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      if (ts.isObjectLiteralExpression(node.initializer)) collect(node.initializer, "");
    } else ts.forEachChild(node, find);
  });

  const used = new Set<ts.Node>();
  const read = (symbol: ts.Symbol | undefined): void => {
    for (const declaration of symbol?.declarations ?? []) used.add(declaration);
  };
  const hardCoded: string[] = [];
  const report = (file: ts.SourceFile, node: ts.Node, text: string): void => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    hardCoded.push(`${file.fileName.slice(root.length + 1)}:${line + 1} ${text.trim()}`);
  };

  for (const file of interfaceFiles(compiled)) {
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAccessExpression(node)) read(checker.getSymbolAtLocation(node.name));
      if (ts.isElementAccessExpression(node)) {
        // A value chosen while running can reach every entry beside it.
        for (const property of checker.getTypeAtLocation(node.expression).getProperties()) {
          read(property);
        }
      }
      if (ts.isJsxText(node) && /\p{L}/u.test(node.text)) report(file, node, node.text);
      const parts = ts.isTemplateExpression(node)
        ? [node.head, ...node.templateSpans.map((span) => span.literal)]
        : ts.isStringLiteralLike(node)
          ? [node]
          : [];
      if (parts.length > 0 && isWording(node as ts.Expression, parts, checker)) {
        report(file, node, node.getText(file));
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return {
    unused: [...entries].filter(([node]) => !used.has(node)).map(([, name]) => name),
    hardCoded,
  };
}

function isWording(
  node: ts.Expression,
  parts: readonly { text: string }[],
  checker: ts.TypeChecker,
): boolean {
  if (!parts.some(({ text }) => /\p{L}/u.test(text))) return false;
  if (/^[.#[]/u.test(parts[0]?.text ?? "")) return false; // A selector.
  for (let above: ts.Node = node; ; above = above.parent) {
    const { parent } = above;
    if (ts.isJsxAttribute(parent)) {
      return spokenAttributes.has(parent.name.getText()) && !isCode(above, node, checker);
    }
    if (ts.isJsxExpression(parent) && !ts.isJsxAttribute(parent.parent)) {
      return !isCode(above, node, checker);
    }
    if (ts.isImportDeclaration(parent) || ts.isLiteralTypeNode(parent)) return false;
    // Developer errors never reach the interface.
    if (ts.isNewExpression(parent) && parent.expression.getText() === "Error") return false;
    if (ts.isCallExpression(parent) && parent.expression.getText() === "failure") return false;
    if (ts.isStatement(parent) || ts.isPropertyAssignment(parent) || ts.isArrowFunction(parent))
      break;
  }
  if (isCode(node, node, checker)) return false;
  return parts.some(({ text }) => /\p{L}{2,} \p{L}{2,}|^\p{Lu}\p{Ll}+/u.test(text));
}

/** A value the program compares or passes on, not something to read. */
function isCode(top: ts.Node, node: ts.Expression, checker: ts.TypeChecker): boolean {
  const { parent } = node;
  if (ts.isBinaryExpression(parent)) {
    const { kind } = parent.operatorToken;
    if (
      kind !== ts.SyntaxKind.QuestionQuestionToken &&
      kind !== ts.SyntaxKind.BarBarToken &&
      kind !== ts.SyntaxKind.AmpersandAmpersandToken &&
      kind !== ts.SyntaxKind.PlusToken
    )
      return true;
  }
  if (ts.isCallExpression(parent) || ts.isArrayLiteralExpression(parent)) {
    if (top !== node) return true;
  }
  const expected = checker.getContextualType(node);
  return (
    expected !== undefined && !(expected.flags & ts.TypeFlags.String) && isIdentifier(expected)
  );
}

function isIdentifier(type: ts.Type): boolean {
  if (type.isStringLiteral()) return true;
  return type.isUnion() && type.types.some((member) => member.isStringLiteral());
}
