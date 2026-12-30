const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("@fluent/syntax");
const { config } = require("../package.json");

/** Strings by their id, with what is put into them: "works-shown[3, 12]". */
const words = {
  getString(id, options) {
    if (typeof options === "string") return `${id}.${options}`;
    const values = Object.values(options?.args ?? {});
    return values.length ? `${id}[${values.join(", ")}]` : id;
  },
  getLocaleID: (id) => `${config.addonRef}-${id}`,
  listed: (parts) => parts.join(" & "),
};

/** What a message says in one language, for these values. */
function writer(locale) {
  const plural = new Intl.PluralRules(locale);
  const name = ({ key }) => key.name ?? key.value;
  const valueOf = ({ id }, args) => {
    if (!Object.hasOwn(args, id.name)) throw new Error(`No $${id.name}`);
    return args[id.name];
  };
  return function write(node, args) {
    switch (node.type) {
      case "Pattern":
        return node.elements.map((one) => write(one, args)).join("");
      case "TextElement":
        return node.value;
      case "Placeable":
        return write(node.expression, args);
      case "StringLiteral":
        return node.parse().value;
      case "VariableReference":
        return String(valueOf(node, args));
      case "SelectExpression": {
        const value = valueOf(node.selector, args);
        const named = (text) => node.variants.find((one) => name(one) === text);
        const chosen =
          named(String(value)) ??
          (typeof value === "number"
            ? named(plural.select(value))
            : undefined) ??
          node.variants.find((one) => one.default);
        return write(chosen.value, args);
      }
      default:
        throw new Error(`Not written here: ${node.type}`);
    }
  };
}

/** The strings a reader of one language sees. One that is missing throws. */
function shippedWords(locale) {
  const file = path.resolve(
    path.dirname(module.filename),
    `../addon/locale/${locale}/addon.ftl`,
  );
  const messages = new Map(
    parse(fs.readFileSync(file, "utf8"), {})
      .body.filter(({ type }) => type === "Message")
      .map((message) => [message.id.name, message]),
  );
  const write = writer(locale);
  return {
    ...words,
    listed: (parts) => new Intl.ListFormat(locale).format([...parts]),
    getString(id, reading = {}) {
      const message = messages.get(id);
      const pattern =
        typeof reading === "string"
          ? message?.attributes.find((one) => one.id.name === reading)?.value
          : message?.value;
      if (!pattern) throw new Error(`No text for ${id} in ${locale}`);
      return write(pattern, reading.args ?? {});
    },
  };
}

module.exports = { shippedWords, words };
