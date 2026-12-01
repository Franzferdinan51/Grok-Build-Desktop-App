import { test } from "node:test"
import assert from "node:assert/strict"
import { activeWorkspaceProject, pickActiveProject, resolveInitialActiveId, type ShellProject } from "./project-select.ts"

const P = (id: string, exists = true): ShellProject => ({ id, name: id, path: `/tmp/${id}`, exists })

test("pickActiveProject: stored id wins, else first listed, null when empty", () => {
  const list = [P("a"), P("b")]
  assert.equal(pickActiveProject(list, "b")?.id, "b")
  assert.equal(pickActiveProject(list, "gone")?.id, "a")
  assert.equal(pickActiveProject(list, null)?.id, "a")
  assert.equal(pickActiveProject([], "a"), null)
})

test("activeWorkspaceProject: a missing active project never binds panels", () => {
  const list = [P("gone", false), P("real")]
  assert.equal(activeWorkspaceProject(list, "gone")?.id, "real")
  assert.equal(activeWorkspaceProject(list, "real")?.id, "real")
  assert.equal(activeWorkspaceProject([P("gone", false)], "gone"), null)
  assert.equal(activeWorkspaceProject([], null), null)
})

test("resolveInitialActiveId: id, then classic path, then first existing", () => {
  const list = [P("a", false), P("b"), P("c")]
  assert.equal(resolveInitialActiveId(list, "c", null), "c")
  assert.equal(resolveInitialActiveId(list, "stale", "/tmp/c"), "c")
  assert.equal(resolveInitialActiveId(list, null, null), "b")
  assert.equal(resolveInitialActiveId([P("a", false)], null, null), "a")
  assert.equal(resolveInitialActiveId([], "x", "/tmp/x"), null)
})
