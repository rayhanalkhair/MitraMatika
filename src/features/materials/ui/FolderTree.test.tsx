// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { materialQuerySchema } from "../schema/library";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions/folders", () => ({
  createFolderAction: vi.fn(),
  moveFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
}));
vi.mock("@/features/trash/actions/material", () => ({ trashFolderAction: vi.fn() }));

import { FolderTree } from "./FolderTree";

const ID = "11111111-1111-4111-8111-111111111111";
const folders = [{ id: ID, name: "Aljabar", parentId: null, materialCount: 0 }];

afterEach(cleanup);

function tree(params: Record<string, string>) {
  return <FolderTree folders={folders} query={materialQuerySchema.parse(params)} />;
}

describe("FolderTree fold", () => {
  it("stays open when the teacher goes from a folder back to all materials", () => {
    const { rerender } = renderWithIntl(tree({ folder: ID }));
    const fold = screen.getByRole("heading", { name: "Folder" }).closest("details");
    expect(fold?.open).toBe(true);
    rerender(tree({}));
    expect(fold?.open).toBe(true);
  });
});
