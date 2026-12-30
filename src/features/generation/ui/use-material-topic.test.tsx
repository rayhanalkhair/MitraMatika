// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generationFormDefaults,
  type GenerationFormValues,
} from "@/features/generation/schema/request-input";
import { useMaterialTopic } from "./use-material-topic";

const mocks = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock("@/features/generation/actions/find-material-topic", () => ({
  findMaterialTopicAction: mocks.find,
}));

const MATERIAL = "55555555-5555-4555-8555-555555555555";
const answer = (stableKey: string) => ({
  ok: true,
  topic: { stableKey, title: stableKey, element: "Aljabar" },
});

const setup = () =>
  renderHook(() => {
    const form = useForm<GenerationFormValues>({
      defaultValues: {
        ...generationFormDefaults(null),
        source: "material",
        materialId: MATERIAL,
      },
    });
    return { form, material: useMaterialTopic(form.control) };
  });

const pause = () => act(() => vi.advanceTimersByTimeAsync(500));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.find.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useMaterialTopic", () => {
  it("asks again for the chosen grade", async () => {
    mocks.find.mockResolvedValueOnce(answer("spldv"));
    mocks.find.mockResolvedValueOnce(answer("bilangan"));
    const { result } = setup();
    await pause();
    expect(mocks.find).toHaveBeenLastCalledWith(
      { materialId: MATERIAL, scope: "all" },
      8,
    );
    expect(result.current.material.topicKey).toBe("spldv");

    act(() => {
      result.current.form.setValue("grade", "7");
    });
    expect(result.current.material.topicKey).toBeNull();
    expect(result.current.material.pending).toBe(true);
    await pause();
    expect(mocks.find).toHaveBeenLastCalledWith(
      { materialId: MATERIAL, scope: "all" },
      7,
    );
    expect(result.current.material.topicKey).toBe("bilangan");
  });

  it("drops an answer that arrives for the previous grade", async () => {
    const late = Promise.withResolvers<ReturnType<typeof answer>>();
    mocks.find.mockReturnValueOnce(late.promise);
    mocks.find.mockResolvedValueOnce(answer("bilangan"));
    const { result } = setup();
    await pause();
    act(() => {
      result.current.form.setValue("grade", "7");
    });
    await pause();
    await act(async () => {
      late.resolve(answer("spldv"));
      await late.promise;
    });
    expect(result.current.material.topicKey).toBe("bilangan");
  });
});
