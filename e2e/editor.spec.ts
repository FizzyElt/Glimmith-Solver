import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("solve, draw and round trip", async ({ page }) => {
    await page.goto("/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const status = page.getByRole("status");
    const board = page.getByLabel("盤面", { exact: true });
    const spot = (x: number, y: number) =>
        board.evaluate(
            (el, [x, y]: [number, number]) => {
                const point = new DOMPoint(80 * x, 80 * y).matrixTransform(
                    (el as SVGSVGElement).getScreenCTM()!,
                );
                return { x: point.x, y: point.y };
            },
            [x, y] as [number, number],
        );
    await expect(page.locator("main")).toHaveCSS("display", "grid");
    await click("求解");
    await expect(status).toContainText("唯一解");
    await expect(status).toContainText("15 個區域");
    await click("編輯");
    await click("新盤面");
    const a = await spot(0.5, 0.5),
        b = await spot(1.5, 0.5);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByText("28 / 30")).toBeVisible();
    await page.getByTitle("復原").click();
    await expect(page.getByText("30 / 30")).toBeVisible();
    for (const [i, name] of ["分隔線", "連接線", "雙生", "異生"].entries()) {
        await click(name);
        const p = await spot(i + 1, 0.5);
        await page.mouse.click(p.x, p.y);
    }
    await page.getByRole("switch", { name: "固定面積" }).click();
    await page.getByRole("switch", { name: "形狀池" }).click();
    await click("新增形狀");
    for (const i of [1, 2, 8]) await click("形狀格 " + i);
    await click("加入形狀池");
    const downloading = page.waitForEvent("download");
    await click("匯出 JSON");
    const file = await (await downloading).path();
    const data = JSON.parse(await readFile(file, "utf8"));
    expect(data.givens.map((e: { state: string }) => e.state)).toEqual(["Separated", "Joined"]);
    expect(data.clues.map((e: { _tag: string }) => e._tag)).toEqual(["Twins", "AntiTwins"]);
    expect(data.rules).toEqual([
        { _tag: "RegionSize", size: 3 },
        { _tag: "ShapePool", shapes: [["##", "#."]] },
    ]);
    await click("新盤面");
    await page.locator("input[type=file]").setInputFiles(file);
    await expect(page.getByLabel("移除形狀 1")).toBeVisible();
    await click("求解");
    await expect(status).toContainText("無解");
});

test("small screens keep the board and settings in reach", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator("main")).toHaveCSS("display", "grid");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await page.getByLabel("增加寬度").click();
    await expect(page.getByText("36 / 36")).toBeVisible();
});
