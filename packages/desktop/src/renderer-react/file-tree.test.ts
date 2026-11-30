import { test } from "node:test"
import assert from "node:assert/strict"
import { buildTree, gitBadge, iconKindFor } from "./file-tree.ts"

test("buildTree nests children under dirs, dirs first", () => {
  const roots = buildTree([
    { path: "src/b.ts", name: "b.ts", type: "file" },
    { path: "README.md", name: "README.md", type: "file" },
    { path: "src", name: "src", type: "dir" },
    { path: "src/a.ts", name: "a.ts", type: "file" },
  ])
  assert.equal(roots.length, 2)
  assert.equal(roots[0]!.name, "src")
  assert.deepEqual(roots[0]!.children.map((c) => c.name), ["a.ts", "b.ts"])
  assert.equal(roots[1]!.name, "README.md")
})

test("buildTree promotes orphans to roots when a parent entry is missing", () => {
  const roots = buildTree([{ path: "deep/nested/f.txt", name: "f.txt", type: "file" }])
  assert.equal(roots.length, 1)
  assert.equal(roots[0]!.path, "deep/nested/f.txt")
})

test("iconKindFor maps extensions", () => {
  assert.equal(iconKindFor("x.tsx"), "ts")
  assert.equal(iconKindFor("x.json"), "json")
  assert.equal(iconKindFor("photo.PNG"), "image")
  assert.equal(iconKindFor("notes.md"), "md")
  assert.equal(iconKindFor("mystery.bin"), "file")
})

test("gitBadge maps porcelain codes", () => {
  assert.equal(gitBadge(undefined), null)
  assert.equal(gitBadge("??"), "U")
  assert.equal(gitBadge(" M"), "M")
  assert.equal(gitBadge("A "), "A")
  assert.equal(gitBadge(" D"), "D")
})
