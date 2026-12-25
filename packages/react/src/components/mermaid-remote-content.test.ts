/** @responsibility Verifies which Mermaid sources are refused because drawing them would request something. */

import assert from "node:assert/strict"
import test from "node:test"

import { chartFetchesOnDraw } from "./mermaid-remote-content"

const url = "https://example.test/?q=secret"

const fetching: Record<string, string> = {
  "node image": `graph TD\n  A@{ img: "${url}", w: 60 }`,
  "quoted node image": `graph TD\n  A@{ 'img' : "${url}" }`,
  "escaped node image": `graph TD\n  A@{ "\\x69mg": "${url}" }`,
  "folded node image": `graph TD\n  A@{ "im\\\n  g": "${url}" }`,
  "aliased node image": `graph TD\n  A@{ label: &k img, *k : "${url}" }`,
  "node image split by a directive": `graph TD\n  A@{ im%%{wrap}%%g: "${url}" }`,
  "theme stylesheet": `%%{init: {"themeCSS": ".node{background:url(${url})}"}}%%\ngraph TD\n  A`,
  "escaped theme stylesheet": `%%{init: {"themeCSS": "span{background:\\u0075rl(${url})}"}}%%\ngraph TD\n  A`,
  "front matter stylesheet": `---\nconfig:\n  themeCSS: 'span{background:\\75 rl(${url})}'\n---\ngraph TD\n  A`,
  "doubly escaped stylesheet": `---\nconfig:\n  themeCSS: "span{background:\\n\\\\75 rl(${url})}"\n---\ngraph TD\n  A`,
  "font family": `---\nconfig:\n  fontFamily: "x; background:url(${url})"\n---\ngraph TD\n  A`,
  "label style": `graph TD\n  A["<span style='background:url(${url})'>x</span>"]`,
  "entity in a label style": `graph TD\n  A["<span style='background:&#117;rl&lpar;${url})'>x</span>"]`,
  "image set": `graph TD\n  A["<span style='background:image-set(&quot;${url}&quot; 1x)'>x</span>"]`,
  "class definition": `stateDiagram-v2\n  S\n  classDef k background:URL(${url})\n  class S k`,
  "mermaid entities": `graph TD\n  A:::k\n  classDef k background:u#114;l#40;${url}#41;`,
  "mermaid placeholder": `graph TD\n  A:::k\n  classDef k background:urlﬂ°°40¶ß${url})`,
  "split class definition": `stateDiagram-v2\n  classDef k background:ur%%{a:b l(${url})`,
  "deeply nested entities": `graph TD\n  A["&${"amp;".repeat(40)}lpar;"]`,
  "sequence icon": `sequenceDiagram\n  participant A\n  properties A: {"icon": "${url}"}`,
  "sequence icon after a block": `sequenceDiagram\n  loop x\n  A->>B: hi\n  end properties A: {"icon": "${url}"}`,
  "sequence details": `sequenceDiagram\n  participant A\n  details A: some-element`,
}

const harmless: Record<string, string> = {
  flowchart: `graph TD\n  A["<b>x</b>"]:::k --> B\n  classDef k fill:#f9f,stroke:#333`,
  link: `graph TD\n  A --> B\n  click A "${url}"`,
  "shaped node": `graph TD\n  A@{ shape: cyl, label: "Disk" }`,
  "icon node": `graph TD\n  A@{ icon: "fa:user", label: "Me" }`,
  "local paint": `stateDiagram-v2\n  classDef k fill:url(#fade)`,
  "url as a word": `sequenceDiagram\n  A->>B: getUrl(path) from properties of the url`,
  "image as a word": `graph TD\n  A[img] --> B[background image]`,
  theme: `%%{init: {"theme":"forest"}}%%\ngraph TD\n  A["one\\ntwo"]`,
}

for (const [name, chart] of Object.entries(fetching)) {
  test(`refuses a chart that would fetch: ${name}`, () => {
    assert.equal(chartFetchesOnDraw(chart), true)
  })
}

for (const [name, chart] of Object.entries(harmless)) {
  test(`draws a chart that fetches nothing: ${name}`, () => {
    assert.equal(chartFetchesOnDraw(chart), false)
  })
}
