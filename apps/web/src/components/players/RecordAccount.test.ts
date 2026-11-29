import { describe, expect, it } from "vitest";
import type { SpaceAssignment } from "@/data/assignments";
import { hasAssignEntry, type RecordAccount } from "./RecordAccount";

const assignment = (status: SpaceAssignment["status"]): SpaceAssignment => ({
  id: "a1",
  playerId: "p1",
  status,
  displayName: "阿杰",
  code: "7F3A9C21",
  assignedAt: "2026-11-29T01:00:00Z",
  ...(status === "confirmed" && { confirmedAt: "2026-11-29T02:00:00Z" }),
});

const assigned: RecordAccount = { status: "confirmed", assignment: assignment("confirmed") };
const waiting: RecordAccount = { status: "pending", assignment: assignment("pending") };

describe("the line under a record's name", () => {
  it("is there only while the record has no account, for the way to assign it", () => {
    expect(hasAssignEntry({ status: "none" })).toBe(true);
  });

  it("is not there once the record is assigned: the header is the one of a record with no line", () => {
    // Not known (the host's own record, a guest's books, a read not answered) is the header with
    // no line; assigned is the same header, with nothing about the account
    expect(hasAssignEntry(assigned)).toBe(hasAssignEntry(undefined));
    expect(hasAssignEntry(assigned)).toBe(false);
  });

  it("is not there while the account has not confirmed: the waiting row stands for it", () => {
    expect(hasAssignEntry(waiting)).toBe(false);
  });
});
