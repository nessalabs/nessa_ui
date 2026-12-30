#!/usr/bin/env node
/**
 * Types into a live document with real keys, as one of two people who have it open, and looks at both windows after each key.
 * - Both windows show the same, apart from paragraphs without words.
 * - Words land where the caret stands, and the caret after them.
 * - The Markdown is the same everywhere, holds no letter written as a number, and the page has no errors.
 *
 * It tells the stories below, which reviews and tests found hard, and then random ones.
 * Run it with `pnpm type:live-document`. STORIES sets how many random ones, and SEED the first of them.
 */

import path from "node:path"
import { pathToFileURL } from "node:url"
import { withLiveDocument, type LivePage } from "./live-document-browser.js"

interface Look { mine: string[]; theirs: string[]; text: string; caret: number; selected: boolean; focused: boolean; markdown: string; same: boolean }

/** A document, where the caret stands, the keys (`=` types words, `+` pastes text, `<` pastes HTML, `@after@words` is someone else writing), and the Markdown it ends as. */
type Told = readonly [text: string, caret: string, keys: readonly string[], markdown?: string]

const bold = "Control+b"
const italic = "Control+i"
const list = "- a\n  - b\n- c\n"
const stories: Told[] = [
  ["Intro\n", "Intro", ["Enter", bold, "=Note:", bold, "=text here", "Enter", "=Next ", bold, "=bold", bold, "= words", "ArrowUp", "ArrowUp"], "Intro\n\n**Note:**&#8203;text here\n\nNext **bold** words\n"],
  ["Intro\n", "Intro", ["Enter", bold, "=Note:", bold, "=text here", "Enter", "=k", "ArrowUp", "Home", ...Array(5).fill("ArrowRight"), "= "], "Intro\n\n**Note:** text here\n\nk\n"],
  ["好\n", "好", ["Enter", bold, "=重要：", bold, "=内容在这里", "Enter", "=第二 ", bold, "=粗体", bold, "= 完", "Enter", "=后面"], "好\n\n**重要：**&#8203;内容在这里\n\n第二 **粗体** 完\n\n后面\n"],
  ["Intro\n", "Intro", ["Enter", "=He said", bold, "=\"no\"", bold, "=again", "Enter", "=Next ", italic, "=ital", italic, "= words"]],
  ["Shopping\n\n- milk\n- eggs\n", "Shopping", ["Enter", bold, "=Note:", bold, "=buy early", "Enter", "=Get ", bold, "=two", bold, "= loaves", "@milk@ (2l)", "=!"]],
  ["Intro\n\nsee [l](https://a.b) end\n", "Intro", ["Enter", bold, "=Note:", bold, "=text", "ArrowDown", "End", "= x ", bold, "=bb"]],
  ["helloworld\n", "hello", [bold, "=(x)", bold, "= and then ", bold, "=really", bold, "= ok", "Enter", "=k"]],
  ["see\n", "see", ["= ", bold, "=bold", italic, "= both"], "see **bold *both***\n"],
  ["one two\n", "one ", [bold, "=very big", bold, "= "], "one **very big** two\n"],
  ["one\n", "one", [bold, "Shift+Enter", "=word"], "one\\\n**word**\n"],
  ["one\n", "one", ["Shift+Enter", "= ", "=x"], "one\\\n&#x20;x\n"],
  ["one\n", "one", ["Shift+Enter", "Shift+Enter", "=x", "ArrowUp", "=mid"], "one\\\nmid\\\nx\n"],
  ["a, b and c\n", "a, b", ["Shift+ArrowLeft", "Shift+ArrowLeft", "Shift+ArrowLeft", bold, "ArrowRight", "=z"]],
  ["see **Note:** text\n\nnext **b** x\n", "Note:", ["ArrowRight", "Backspace", "= "], "see **Note:** text\n\nnext **b** x\n"],
  ["one\n\n**(b)** c\n", "§(b)", ["Backspace", "= "], "one **(b)** c\n"],
  [list, "a", ["Enter", "Enter", "Control+z", "=typed"], "- atyped\n- b\n- c\n"],
  [list, "a", ["Enter", "Enter", "@c@Q", "=typed"], "- a\n\ntyped\n\n- b\n- cQ\n"],
  [list, "a", ["Enter", "Enter", "@b@Q", "=typed"], "- a\n\ntyped\n\n- bQ\n- c\n"],
  [list, "a", ["Enter", "Enter", "ArrowDown", "=k", "ArrowUp", "=j"], "- a\n\nj\n\n- kb\n- c\n"],
  [list, "a", ["Enter", "Enter", "=x", "Control+z", "Control+z", "Control+Shift+z"], "- a\n\nx\n\n- b\n- c\n"],
  ["- a\n  - b\n  - c\n- d\n", "b", ["Enter", "Enter", "Enter", "=new"], "- a\n  - b\n\nnew\n\n- c\n- d\n"],
  ["- one two\n  - b\n  - c\n", "one", ["Enter", "=x"]],
  ["- a\n  - b\n    - c\n- d\n", "§b", ["Backspace", "=x", "Backspace", "Backspace", "=y"]],
  ["1. a\n   1. b\n2. c\n", "a", ["Enter", "=x", "Enter", "Enter", "=y"]],
  ["1. a\n2. b\n3. c\n", "a", ["Enter", "=x", "Tab", "Enter", "=y", "Shift+Tab", "Enter", "Backspace", "=p"]],
  ["1. a\n2. b\n   1. c\n3. e\n", "c", ["Enter", "=d", "Shift+Tab"]],
  ["- [ ] a\n  - [ ] b\n", "a", ["Enter", "Backspace", "=x"], "- [ ] a\n\nx\n\n- [ ] b\n"],
  ["- a\n\n  second\n- b\n", "a", ["Enter", "Enter", "=x"], "- a\n\nx\n\nsecond\n\n- b\n"],
  ["- a\n\n  ```js\n  x\n  ```\n- b\n", "a", ["Enter", "Enter", "=x"]],
  ["- a\n\npara\n\n- b\n", "§para", ["Backspace", "Backspace", "=k", "Control+z", "Control+z"]],
  ["abc\n\nnext\n", "abc", ["Enter", "Tab", "=hello", "Control+z"], "abc\n\nnext\n"],
  ["> a\n>\n> b\n", "a", ["Enter", "Tab", "=x"], "> a\n>\n> x\n>\n> b\n"],
  ["> a\n\nnext\n", "a", ["Enter", "Enter", "=x", "Enter", "Backspace", "Backspace"]],
  ["# Head line\n\ntext\n", "Head", ["Enter", "=x", "Backspace", "Backspace"]],
  ["```js\nab\n```\n\nafter\n", "ab", ["Enter", "= x", "Enter", "Enter", "=y", "ArrowDown", "=z"]],
  ["| a | b |\n| - | - |\n| c | d |\n", "c", ["Shift+Enter", "=x", "Tab", "=y", "Tab", "=n"]],
  ["see [link](https://a.b) x\n", "link", ["=s", "ArrowRight", "=t", "Enter", "=u"]],
  ["one two three\n", "two", ["Control+Backspace", "=x", "Control+Backspace", "Control+Backspace", "=new"]],
  ["# h\n\n- a\n- b\n\npara\n", "a", ["Control+a", "=x", "Control+z", "Control+a", "Backspace", "=y", "Enter", "=z"]],
  ["\n", "", ["=# Title", "Enter", "=- one", "Enter", "=two", "Enter", "Tab", "=deep", "Enter", "Enter", "Enter", "=para", "Enter", "=1. first", "Enter", "=second"]],
  ["\n", "", ["=[] a", "Enter", "=b", "Enter", "Tab", "=c", "Enter", "Enter", "Backspace", "Backspace", "=z"]],
]

stories.push(
  ["x\n", "x", ["Enter", "+**Note:**&#8203;text", "=!"], "x\n\n**Note:**&#8203;\u200btext!\n"],
  ["x\n", "x", ["Enter", "<<p>open <b>C:\\</b>temp now</p>", "=!"], "x\n\nopen **C:\\\\**&#8203;temp now!\n"],
  ["use here\n", "use ", [bold, "=C:\\", bold, "=temp x"], "use **C:\\\\**&#8203;temp xhere\n"],
  ["now ~~5$~~ 🎉 ok\n", "5$", ["ArrowRight", "Backspace", "=a"]],
  ["use here\n", "use ", [bold, "=done!", bold, "=🎉 "], "use **done!**&#8203;🎉 here\n"],
  ["use it\n", "use", ["= 🎉", bold, "=(new)"], "use 🎉&#8203;**(new)** it\n"],
  ["`foo`s ok\n", "§foo", ["Shift+ArrowRight", "Shift+ArrowRight", "Shift+ArrowRight", bold], "**`foo`**&#8203;s ok\n"],
  ["# Head\n", "Head", ["= C:\\", "Shift+Enter", "=next"], "# Head C:\\\\<br />next\n"],
  ["- Head\n", "Head", ["= C:\\", "Shift+Enter", "=next"], "- Head C:\\\\\\\n  next\n"],
  ["| a | b |\n| - | - |\n| c | d |\n", "c", ["= C:\\", "Shift+Enter", "=next"]],
  ["| a | b |\n| - | - |\n| c | d |\n", "c", ["= C:\\", "= ", "= ", "=x"]],
  ["see `noon` ok\n", "noon", ["Shift+Enter", "=ab"], "see `noon`\\\n`ab` ok\n"],
  ["`noon` ok\n", "noon", ["Shift+Home", "Shift+Enter", "=ab"], "\\\n`ab` ok\n"],
  ["**Note:** \u200btext\n", "Note:", ["ArrowRight", "Backspace"], "**Note:**&#8203;\u200btext\n"],
)

const documents = [
  "# Plan\n\nWe **meet** on *Friday* at `noon` ok.\n\n- one\n- two\n  - deep\n- three\n\nlast words\n",
  "intro text\n\n1. alpha\n2. beta\n3. gamma\n\n- [ ] todo a\n- [x] todo b\n\nsee [link](https://a.b) here\n",
  "> quoted words\n>\n> second\n\n| a | b |\n| - | - |\n| cell | d **e** |\n\ntail line\\\nnext line\n\n## Head two\n\nend\n",
  "* star one\n* star two\n\n  para in item\n\n* star three\n   1. num\n   2. num b\n\n```js\nlet a = 1\n\nlet b\n```\n\nafter code\n",
]
const keys = ["Enter", "Enter", "Backspace", "Backspace", "Delete", "Shift+Enter", "Tab", "Shift+Tab", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End",
  bold, bold, italic, "Control+z", "Control+Shift+z", "Shift+ArrowLeft", "Shift+Home", "Control+Backspace", "=ab", "=x:", "= ", "=（注）", "=\"no\"", "=word two ", "=a. b, c", "= y", "=- ", "=1. ", "=🎉", "=C:\\", "+**Note:** text", "<<b>two:</b>three"]

const seedOf = (first: number) => {
  let state = first * 7919 >>> 0
  return () => {
    state = state + 0x6d2b79f5 >>> 0
    let mixed = Math.imul(state ^ state >>> 15, 1 | state)
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296
  }
}

function randomStory(seed: number): Told {
  const next = seedOf(seed)
  const pick = <Item,>(items: readonly Item[]) => items[Math.floor(next() * items.length)]
  const text = pick(documents)
  const word = pick(text.match(/[a-zA-Z]{2,}/g)!.filter(found => !["https", "js"].includes(found)))
  return [text, (next() < 0.35 ? "§" : "") + word, Array.from({ length: 5 + Math.floor(next() * 8) }, () => pick(keys))]
}

/** Words that start no list, heading or code by themselves. */
const plain = /^=[^#`>*_~[\]\-.\d]+$/

export type StoryOutcome =
  | { readonly status: "passed" }
  | { readonly status: "unfocused"; readonly detail: string }
  | { readonly status: "failed"; readonly problem: string }

/** Classifies editor focus loss: written stories must fail; random stories are counted apart. */
export function classifyFocusLoss(isRandom: boolean, at: string): StoryOutcome {
  return isRandom
    ? { status: "unfocused", detail: `the editor lost focus ${at}` }
    : { status: "failed", problem: `the editor lost focus ${at}` }
}

async function tell(page: LivePage, [text, caret, pressed, markdown]: Told, isRandom: boolean): Promise<StoryOutcome> {
  const look = () => page.evaluate("window.__look()") as Promise<Look>
  await page.evaluate(`window.__open(${JSON.stringify(text)})`)
  await page.waitForSelector("#theirs [contenteditable=true]")
  await page.waitForTimeout(60)
  await page.evaluate(`window.__caret(${JSON.stringify(caret)})`)
  await page.waitForTimeout(30)
  let before = await look()
  for (const [index, key] of pressed.entries()) {
    if (key.startsWith("=")) await page.keyboard.type(key.slice(1))
    else if (key.startsWith("@")) {
      await page.evaluate(`window.__write(...${JSON.stringify(key.slice(1).split("@"))})`)
      await page.waitForTimeout(100)
    } else if (/^[+<]./.test(key)) {
      await page.evaluate(`window.__hold(${JSON.stringify(key[0] === "<" ? "text/html" : "text/plain")}, ${JSON.stringify(key.slice(1))})`)
      await page.keyboard.press("Control+c")
      await page.keyboard.press("Control+v")
    } else await page.keyboard.press(key)
    let now = await look()
    for (let tries = 0; tries < 10 && (!now.same || now.mine.join("\n") !== now.theirs.join("\n")); tries++) {
      await page.waitForTimeout(20)
      now = await look()
    }
    const at = `after ${pressed.slice(0, index + 1).join(" ")}\n  markdown ${JSON.stringify(now.markdown)}`
    if (!now.same) return { status: "failed", problem: `the text differs ${at}` }
    if (now.mine.join("\n") !== now.theirs.join("\n")) return { status: "failed", problem: `the windows differ ${at}\n  mine   ${JSON.stringify(now.mine)}\n  theirs ${JSON.stringify(now.theirs)}` }
    if (/&#x(?!20;)[\da-f]+;/i.test(now.markdown)) return { status: "failed", problem: `a letter is a number ${at}` }
    const typed = key.slice(1)
    if (plain.test(key) && !before.selected && before.caret >= 0 && (now.text !== before.text.slice(0, before.caret) + typed + before.text.slice(before.caret) || now.caret !== before.caret + typed.length))
      return { status: "failed", problem: `the words went elsewhere ${at}\n  had ${JSON.stringify(before.text)} ${before.caret}\n  now ${JSON.stringify(now.text)} ${now.caret}` }
    if (!now.focused) return classifyFocusLoss(isRandom, at)
    if (process.env.TRACE) process.stdout.write(`${key}  ${JSON.stringify(now)}\n`)
    before = now
  }
  if (markdown !== undefined && before.markdown !== markdown) return { status: "failed", problem: `the text is ${JSON.stringify(before.markdown)}\n  and should be ${JSON.stringify(markdown)}` }
  return { status: "passed" }
}

if (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await withLiveDocument("live-document-typing-page.tsx", async page => {
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    const first = Number(process.env.SEED ?? 1)
    const told = [...stories, ...Array.from({ length: Number(process.env.STORIES ?? 60) }, (_, index) => randomStory(first + index))]
    let failed = 0
    let unfocused = 0
    for (const [index, story] of told.entries()) {
      const isRandom = index >= stories.length
      const outcome = await tell(page, story, isRandom).catch((error: Error): StoryOutcome => ({ status: "failed", problem: error.message }))
      const pageError = errors.splice(0).join("\n")
      if (pageError) {
        failed++
        process.stdout.write(`${!isRandom ? `story ${index + 1}` : `seed ${first + index - stories.length}`} in ${JSON.stringify(story[0])} at ${story[1]}: ${pageError}\n`)
        continue
      }
      if (outcome.status === "unfocused") {
        unfocused++
        continue
      }
      if (outcome.status === "failed") {
        failed++
        process.stdout.write(`${!isRandom ? `story ${index + 1}` : `seed ${first + index - stories.length}`} in ${JSON.stringify(story[0])} at ${story[1]}: ${outcome.problem}\n`)
      }
    }
    const passed = told.length - failed - unfocused
    process.stdout.write(`${passed} of ${told.length} stories went well${unfocused ? ` (${unfocused} random lost focus)` : ""}\n`)
    if (failed) process.exitCode = 1
  })
}
