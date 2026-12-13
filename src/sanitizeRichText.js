const ALLOWED_TAGS = new Set([
  "b",
  "blockquote",
  "br",
  "code",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "strong",
  "u",
  "ul",
]);

const CONTENT_BLOCKING_TAGS = new Set([
  "iframe",
  "object",
  "script",
  "style",
  "svg",
  "template",
]);

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function sanitizeNode(node) {
  if (node.nodeType === 3) return escapeHtml(node.nodeValue || "");
  if (node.nodeType !== 1) return "";

  const tagName = node.tagName.toLowerCase();
  if (CONTENT_BLOCKING_TAGS.has(tagName)) return "";

  const children = Array.from(node.childNodes, sanitizeNode).join("");
  if (!ALLOWED_TAGS.has(tagName)) return children;
  if (tagName === "br" || tagName === "hr") return `<${tagName}>`;
  return `<${tagName}>${children}</${tagName}>`;
}

export function sanitizeRichText(html) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  return Array.from(parsed.body.childNodes, sanitizeNode).join("");
}
