import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openSettings(page: Page) {
    const toggle = page.getByRole("button", { name: "設定", exact: true });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

test("canvas layout has no outer scrollbar and toggles settings drawer", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollHeight).toBe(overflow.clientHeight);
    expect(overflow.scrollWidth).toBe(overflow.clientWidth);

    await expect(page.getByRole("complementary", { name: "設定面板" })).toHaveCount(0);
    await openSettings(page);
    await expect(page.getByRole("complementary", { name: "設定面板" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary", { name: "設定面板" })).toHaveCount(0);
});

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
    await openSettings(page);
    await expect(page.getByText("28 / 30")).toBeVisible();
    await page.getByTitle("復原").click();
    await expect(page.getByText("30 / 30")).toBeVisible();
    await click("關閉設定");
    for (const [i, name] of ["分隔線", "連接線", "雙生", "異生"].entries()) {
        await click(name);
        const p = await spot(i + 1, 0.5);
        await page.mouse.click(p.x, p.y);
    }
    await openSettings(page);
    await page.getByLabel("面積限制").selectOption("fixed");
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

test("small screens keep the board and settings in reach without outer scrollbars", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator("main")).toHaveCSS("display", "grid");
    const overflow = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBe(375);
    expect(overflow.scrollHeight).toBe(overflow.clientHeight);
    await openSettings(page);
    await page.getByLabel("增加寬度").click();
    await expect(page.getByText("36 / 36")).toBeVisible();
    await page.getByRole("button", { name: "關閉設定" }).click();
    await page.getByRole("button", { name: "載入範例" }).click();
    await page.getByRole("menuitem", { name: /羅盤/ }).click();
    await page.getByRole("button", { name: "求解", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("draw, erase and solve a rose window", async ({ page }) => {
    await page.goto("/");
    await page.locator("input[type=file]").setInputFiles("fixtures/rose-window.json");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const board = page.getByLabel("盤面", { exact: true });
    await expect(board.locator('svg[width="40"]')).toHaveCount(6);
    const point = () =>
        board.evaluate((el) => {
            const p = new DOMPoint(40, 40).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
            return { x: p.x, y: p.y };
        });
    await click("橡皮擦");
    await point().then(({ x, y }) => page.mouse.click(x, y));
    await expect(board.locator('svg[width="40"]')).toHaveCount(5);
    await click("窗花");
    await click("紅圓窗");
    await point().then(({ x, y }) => page.mouse.click(x, y));
    await click("求解");
    await expect(page.getByRole("status")).toContainText("唯一解");
    await expect(board.locator('svg[width="40"]')).toHaveCount(6);
});

test("place all five rose window kinds and solve", async ({ page }) => {
    await page.goto("/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    await click("新盤面");
    await click("窗花");
    const board = page.getByLabel("盤面", { exact: true });
    for (const [i, name] of ["紅圓窗", "藍方窗", "黃三角窗", "綠菱窗", "紫六角窗"].entries()) {
        await click(name);
        const point = await board.evaluate((el, index) => {
            const p = new DOMPoint(40 + 80 * index, 40).matrixTransform(
                (el as SVGSVGElement).getScreenCTM()!,
            );
            return { x: p.x, y: p.y };
        }, i);
        await page.mouse.click(point.x, point.y);
    }
    await expect(board.locator('svg[width="40"]')).toHaveCount(5);
    await click("求解");
    await expect(page.getByRole("status")).toContainText("1 個區域");
});

test("edit a piece, solve the sample, erase and redraw", async ({ page }) => {
    await page.goto("/");
    await page.locator("input[type=file]").setInputFiles("fixtures/piece.json");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const board = page.getByLabel("盤面", { exact: true });
    const pieces = board.locator('g[aria-label="拼塊"]');
    await expect(pieces).toHaveCount(3);
    const cell = async () => {
        const { x, y } = await board.evaluate((el) => {
            const p = new DOMPoint(280, 200).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
            return { x: p.x, y: p.y };
        });
        await page.mouse.click(x, y);
    };
    await click("拼塊");
    await cell();
    await expect(page.getByRole("dialog")).toContainText("面積 8 格");
    await click("儲存拼塊");
    await click("求解");
    await expect(page.getByRole("status")).toContainText("4 個區域");
    await click("橡皮擦");
    await cell();
    await expect(pieces).toHaveCount(2);
    await click("拼塊");
    await cell();
    await click("形狀格 1");
    await click("形狀格 2");
    await click("儲存拼塊");
    await expect(pieces).toHaveCount(3);
});

test("toggle global mismatch and restore it on import", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const toggle = page.getByRole("switch", { name: "相異", exact: true });
    await toggle.click();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("無解");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "匯出 JSON" }).click();
    const file = await (await download).path();
    await page.getByRole("button", { name: "新盤面" }).click();
    await expect(toggle).not.toBeChecked();
    await page.locator("input[type=file]").setInputFiles(file);
    await expect(toggle).toBeChecked();
});

test("restore a missing palisade and solve six islands", async ({ page }) => {
    await page.goto("/");
    await page.locator("input[type=file]").setInputFiles("fixtures/palisade.json");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const board = page.getByLabel("盤面", { exact: true });
    const fences = board.locator('g[aria-label^="圍欄"]');
    await expect(fences).toHaveCount(17);
    const mark = async () => {
        const { x, y } = await board.evaluate((el) => {
            const p = new DOMPoint(40, 120).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
            return { x: p.x, y: p.y };
        });
        await page.mouse.click(x, y);
    };
    await click("橡皮擦");
    await mark();
    await expect(fences).toHaveCount(16);
    await click("圍欄");
    await click("單邊");
    await mark();
    await expect(fences).toHaveCount(17);
    await click("求解");
    await expect(page.getByRole("status")).toContainText("唯一解");
    await expect(page.getByRole("status")).toContainText("13 個區域");
});

test("place, edit, solve and erase an area number", async ({ page }) => {
    await page.goto("/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const board = page.getByLabel("盤面", { exact: true });
    const areaLabel = (n: number) =>
        board
            .locator(":scope > text:not([aria-hidden])")
            .filter({ hasText: new RegExp("^" + n + "$") });
    const cell = async (x = 0, y = 0) => {
        const p = await board.evaluate(
            (el, [cx, cy]: [number, number]) => {
                const pt = new DOMPoint(40 + cx * 80, 40 + cy * 80).matrixTransform(
                    (el as SVGSVGElement).getScreenCTM()!,
                );
                return { x: pt.x, y: pt.y };
            },
            [x, y] as [number, number],
        );
        await page.mouse.click(p.x, p.y);
    };
    await click("新盤面");
    await click("面積");
    await cell(0, 0);
    await expect(areaLabel(3)).toBeVisible();
    await page.keyboard.type("18");
    await expect(areaLabel(18)).toBeVisible();
    await expect(page.getByLabel("面積格數")).toHaveValue("18");
    await cell(1, 0);
    await expect(areaLabel(18)).toHaveCount(2);
    await page.keyboard.press("Backspace");
    await expect(areaLabel(18)).toHaveCount(1);
    await cell(0, 0);
    await page.keyboard.type("30");
    await expect(areaLabel(30)).toBeVisible();
    await click("求解");
    await expect(page.getByRole("status")).toContainText("唯一解");
    await click("橡皮擦");
    await cell(0, 0);
    await expect(areaLabel(30)).toHaveCount(0);
    await page.locator("input[type=file]").setInputFiles("fixtures/area.json");
    await expect(areaLabel(18)).toHaveCount(5);
    await click("求解");
    await expect(page.getByRole("status")).toContainText("4 個區域", { timeout: 15000 });
});

test("mixing toggle, import and solve with area clues", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const toggle = page.getByRole("switch", { name: "混合", exact: true });
    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "新盤面" }).click();
    await expect(toggle).not.toBeChecked();
    await page.locator("input[type=file]").setInputFiles("fixtures/mixing.json");
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("edit inclusive range and solve the piece example", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const mode = page.getByLabel("面積限制");
    await mode.selectOption("range");
    const min = page.getByLabel("最少格數", { exact: true });
    const max = page.getByLabel("最多格數", { exact: true });
    await expect(min).toHaveValue("3");
    await expect(max).toHaveValue("5");
    await min.fill("6");
    await min.press("Enter");
    await expect(max).toHaveValue("6");
    await page.getByRole("button", { name: "新盤面" }).click();
    await expect(mode).toHaveValue("none");
    await page.locator("input[type=file]").setInputFiles("fixtures/range.json");
    await expect(mode).toHaveValue("range");
    await expect(min).toHaveValue("3");
    await expect(max).toHaveValue("5");
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("switch between one-sided limits and restore the exported minimum", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const mode = page.getByLabel("面積限制");
    const min = page.getByLabel("最少格數", { exact: true });
    const max = page.getByLabel("最多格數", { exact: true });
    await mode.selectOption("min");
    await expect(min).toHaveValue("2");
    await expect(max).toHaveCount(0);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "匯出 JSON" }).click();
    const file = await (await download).path();
    await mode.selectOption("max");
    await expect(min).toHaveCount(0);
    await expect(max).toHaveValue("5");
    await page.locator("input[type=file]").setInputFiles(file);
    await expect(mode).toHaveValue("min");
    await expect(min).toHaveValue("2");
});

test("toggle solitary, reset and solve the three-symbol example", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const toggle = page.getByRole("switch", { name: "獨居", exact: true });
    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "新盤面" }).click();
    await expect(toggle).not.toBeChecked();
    await page.locator("input[type=file]").setInputFiles("fixtures/solitary.json");
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("cycle boundary symbols, rose windows and palisade patterns with wheel and brackets", async ({
    page,
}) => {
    await page.goto("/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const board = page.getByLabel("盤面", { exact: true });
    const center = () =>
        board.evaluate((el) => {
            const p = new DOMPoint(40, 40).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
            return { x: p.x, y: p.y };
        });

    await button("雙生").click();
    await board.hover();
    await page.mouse.wheel(0, 100);
    await expect(button("異生")).toHaveAttribute("aria-pressed", "true");
    await page.mouse.wheel(0, -100);
    await expect(button("雙生")).toHaveAttribute("aria-pressed", "true");

    await button("窗花").click();
    await expect(button("紅圓窗")).toHaveAttribute("aria-pressed", "true");
    await board.hover();
    await page.mouse.wheel(0, 100);
    await expect(button("藍方窗")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("[");
    await expect(button("紅圓窗")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("[");
    await expect(button("紫六角窗")).toHaveAttribute("aria-pressed", "true");

    await button("圍欄").click();
    await expect(button("相鄰兩邊")).toHaveAttribute("aria-pressed", "true");
    await board.hover();
    await page.mouse.wheel(0, 100);
    await expect(button("相對兩邊")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("]");
    await expect(button("三邊")).toHaveAttribute("aria-pressed", "true");
    const point = await center();
    await page.mouse.click(point.x, point.y);
    await expect(board.locator('g[aria-label="圍欄：三邊"]')).toHaveCount(1);

    await button("格子").click();
    await board.hover();
    await page.mouse.wheel(0, 100);
    await expect(button("格子")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("rectangle modes are exclusive and survive JSON round trip", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const mode = page.getByLabel("矩形限制");
    await expect(mode).toHaveValue("none");
    await mode.selectOption("Rectangle");
    await mode.selectOption("NonRectangle");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "匯出 JSON" }).click();
    const file = await (await download).path();
    const { rules } = JSON.parse(await readFile(file, "utf8"));
    expect(rules).toContainEqual({ _tag: "NonRectangle" });
    expect(rules).not.toContainEqual({ _tag: "Rectangle" });
    await page.getByRole("button", { name: "新盤面" }).click();
    await expect(mode).toHaveValue("none");
    await page.locator("input[type=file]").setInputFiles(file);
    await expect(mode).toHaveValue("NonRectangle");
});

test("solve rectangle and solitary clues without enabling a shape pool", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    await page.locator("input[type=file]").setInputFiles("fixtures/rectangle-solitary.json");
    await expect(page.getByLabel("矩形限制")).toHaveValue("Rectangle");
    await expect(page.getByRole("switch", { name: "形狀池", exact: true })).not.toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("enable and clear differentiation, then load and solve the example", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const toggle = page.getByRole("switch", { name: "差異化", exact: true });
    const clear = page.getByRole("button", { name: "清除全域規則" });
    await toggle.click();
    await expect(toggle).toBeChecked();
    await clear.click();
    await expect(toggle).not.toBeChecked();
    await page.locator("input[type=file]").setInputFiles("fixtures/differentiation.json");
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("keyboard shortcuts, hover-to-type area, click-to-toggle, samples menu and persistence", async ({
    page,
}) => {
    await page.goto("/");
    const board = page.getByLabel("盤面", { exact: true });
    const status = page.getByRole("status");
    const spot = (x: number, y: number) =>
        board.evaluate(
            (el, [cx, cy]: [number, number]) => {
                const pt = new DOMPoint(cx * 80, cy * 80).matrixTransform(
                    (el as SVGSVGElement).getScreenCTM()!,
                );
                return { x: pt.x, y: pt.y };
            },
            [x, y] as [number, number],
        );

    await expect(board).toBeVisible();
    // Ctrl+Enter solves and Escape returns to editing
    await page.keyboard.press("Control+Enter");
    await expect(status).toContainText("唯一解");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "求解" })).toBeVisible();

    // Sample dropdown menu
    await page.getByRole("button", { name: "載入範例" }).click();
    await page.getByRole("menuitem", { name: /基礎盤面/ }).click();
    await expect(status).toContainText("已載入範例：基礎盤面");

    // Keyboard tool shortcuts & wheel cycling between Separated and Joined
    await page.keyboard.press("s");
    await expect(page.getByRole("button", { name: "分隔線" })).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await page.keyboard.press("]");
    await expect(page.getByRole("button", { name: "連接線" })).toHaveAttribute(
        "aria-pressed",
        "true",
    );

    // New board, hover-to-type area without clicking, and click-to-toggle rose
    await page.getByRole("button", { name: "新盤面" }).click();
    await page.keyboard.press("a");
    const c0 = await spot(0.5, 0.5);
    await page.mouse.move(c0.x, c0.y);
    await page.keyboard.type("9");
    await expect(
        board.locator(":scope > text:not([aria-hidden])").filter({ hasText: /^9$/ }),
    ).toHaveCount(1);

    await page.keyboard.press("r");
    const c1 = await spot(1.5, 0.5);
    await page.mouse.click(c1.x, c1.y);
    await expect(board.locator('svg[width="40"]')).toHaveCount(1);
    // Click same cell again to toggle off
    await page.mouse.click(c1.x, c1.y);
    await expect(board.locator('svg[width="40"]')).toHaveCount(0);

    // Auto-save persists across reload
    await page.reload();
    await expect(
        board.locator(":scope > text:not([aria-hidden])").filter({ hasText: /^9$/ }),
    ).toHaveCount(1);
});

test("4-side board expansion and shape dialog rotate/delete", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "新盤面" }).click();
    await openSettings(page);
    await page.getByRole("button", { name: "增加上側" }).click();
    await page.getByRole("button", { name: "增加左側" }).click();
    await expect(page.getByLabel("寬度", { exact: true })).toHaveValue("6");
    await expect(page.getByLabel("高度", { exact: true })).toHaveValue("7");
    await page.getByRole("button", { name: "關閉設定" }).click();

    await page.keyboard.press("b");
    const board = page.getByLabel("盤面", { exact: true });
    const c = await board.evaluate((el) => {
        const pt = new DOMPoint(40, 40).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
        return { x: pt.x, y: pt.y };
    });
    await page.mouse.click(c.x, c.y);
    await page.getByRole("button", { name: "形狀格 1", exact: true }).click();
    await page.getByRole("button", { name: "形狀格 2", exact: true }).click();
    await page.getByRole("button", { name: "順時針旋轉" }).click();
    await page.getByRole("button", { name: "儲存拼塊" }).click();
    await expect(board.locator('g[aria-label="拼塊"]')).toHaveCount(1);

    await page.mouse.click(c.x, c.y);
    await page.getByRole("button", { name: "刪除此拼塊" }).click();
    await expect(board.locator('g[aria-label="拼塊"]')).toHaveCount(0);
});

test("toggle, clear and import Match, then solve rotated copies", async ({ page }) => {
    await page.goto("/");
    await openSettings(page);
    const toggle = page.getByRole("switch", { name: "相同", exact: true });
    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "清除全域規則" }).click();
    await expect(toggle).not.toBeChecked();
    await page.locator("input[type=file]").setInputFiles("fixtures/match.json");
    await expect(toggle).toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("solve the Match and Solitary fence sample without enabling ShapePool", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "載入範例" }).click();
    await page.getByRole("menuitem", { name: /相同 × 獨居/ }).click();
    await openSettings(page);
    await expect(page.getByRole("switch", { name: "形狀池", exact: true })).not.toBeChecked();
    await page.getByRole("button", { name: "求解" }).click();
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("watchtower at an outer vertex can be changed, saved and erased", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "新盤面", exact: true }).click();
    await page.keyboard.press("w");
    await page.keyboard.press("1");
    const point = await page.getByLabel("盤面", { exact: true }).evaluate((el) => {
        const { x, y } = new DOMPoint(80, 0).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
        return { x, y };
    });
    const clues = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem("glimmith:draft:v1")!).clues);
    await page.mouse.click(point.x, point.y);
    await expect.poll(clues).toEqual([{ _tag: "Watchtower", vertex: [1, 0], count: 1 }]);
    await page.getByRole("button", { name: "望塔 2 點" }).click();
    await page.mouse.click(point.x, point.y);
    await expect.poll(clues).toEqual([{ _tag: "Watchtower", vertex: [1, 0], count: 2 }]);
    await page.mouse.click(point.x, point.y, { button: "right" });
    await expect.poll(clues).toEqual([]);
});

test("inequality changes direction on an edge and solves the sample", async ({ page }) => {
    await page.goto("/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    await click("新盤面");
    await click("不等號");
    const { x, y } = await page.getByLabel("盤面", { exact: true }).evaluate((el) => {
        const p = new DOMPoint(40, 80).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
        return { x: p.x, y: p.y };
    });
    const clues = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem("glimmith:draft:v1")!).clues);
    await page.mouse.click(x, y);
    await expect.poll(clues).toEqual([{ _tag: "Inequality", cell: [0, 0], direction: "Down" }]);
    await page.keyboard.press("i");
    await page.mouse.click(x, y);
    await expect.poll(clues).toEqual([{ _tag: "Inequality", cell: [0, 1], direction: "Up" }]);
    await page.mouse.click(x, y, { button: "right" });
    await expect.poll(clues).toEqual([]);
    await click("載入範例");
    await page.getByRole("menuitem", { name: /不等號/ }).click();
    await click("求解");
    await expect(page.getByRole("status")).toContainText("35 個區域");
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("loop and brick patterns toggle independently, persist, clear and solve", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "新盤面", exact: true }).click();
    await openSettings(page);
    const loop = page.getByRole("switch", { name: "環紋", exact: true });
    const brick = page.getByRole("switch", { name: "磚紋", exact: true });
    await loop.click();
    await brick.click();
    await expect(loop).toBeChecked();
    await expect(brick).toBeChecked();
    await page.reload();
    await openSettings(page);
    await expect(loop).toBeChecked();
    await expect(brick).toBeChecked();
    await page.getByRole("button", { name: "清除全域規則" }).click();
    await expect(loop).not.toBeChecked();
    await expect(brick).not.toBeChecked();
    for (const name of ["loop", "brick"]) {
        await page.locator("input[type=file]").setInputFiles("fixtures/" + name + "-pattern.json");
        await expect(loop).toBeChecked({ checked: name === "loop" });
        await expect(brick).toBeChecked({ checked: name === "brick" });
        await page.getByRole("button", { name: "求解", exact: true }).click();
        await expect(page.getByRole("status")).toContainText("唯一解");
        await page.getByRole("button", { name: "編輯", exact: true }).click();
    }
});

test("difference supports zero, editing, removal and the shape pool example", async ({ page }) => {
    await page.goto("/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    await click("新盤面");
    await page.keyboard.press("d");
    await page.keyboard.press("0");
    const board = page.getByLabel("盤面", { exact: true });
    const { x, y } = await board.evaluate((el) => {
        const p = new DOMPoint(80, 40).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
        return { x: p.x, y: p.y };
    });
    const clues = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem("glimmith:draft:v1")!).clues);
    await page.mouse.click(x, y);
    await page.mouse.move(0, 0);
    await expect(board.getByText("0", { exact: true })).toBeVisible();
    await expect
        .poll(clues)
        .toEqual([{ _tag: "Difference", cell: [0, 0], direction: "Right", value: 0 }]);
    await page.keyboard.press("]");
    await page.mouse.click(x, y);
    await expect
        .poll(clues)
        .toEqual([{ _tag: "Difference", cell: [0, 0], direction: "Right", value: 1 }]);
    await page.mouse.click(x, y, { button: "right" });
    await expect.poll(clues).toEqual([]);
    await click("載入範例");
    await page.getByRole("menuitem", { name: /差值/ }).click();
    await click("求解");
    await expect(page.getByRole("status")).toContainText("29 個區域");
    await expect(page.getByRole("status")).toContainText("唯一解");
});

test("compass distinguishes a blank direction from zero", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "新盤面", exact: true }).click();
    await page.getByRole("button", { name: "羅盤", exact: true }).click();
    await page.getByLabel("羅盤右").fill("");
    await page.getByLabel("羅盤左").fill("0");
    await page.getByLabel("羅盤上").fill("2");
    const board = page.getByLabel("盤面", { exact: true });
    const { x, y } = await board.evaluate((el) => {
        const p = new DOMPoint(120, 200).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
        return { x: p.x, y: p.y };
    });
    await page.mouse.click(x, y);
    await page.mouse.move(0, 0);
    await expect(board.getByLabel("上2")).toBeVisible();
    await expect(board.getByLabel("左0")).toBeVisible();
    await expect(board.getByLabel("右2")).toHaveCount(0);
    await page.mouse.click(x, y, { button: "right" });
    await page.mouse.move(0, 0);
    await expect(board.getByLabel("左0")).toHaveCount(0);
});

test("shared shortcuts cycle twins, inequalities and roses without stealing input focus", async ({
    page,
}) => {
    await page.goto("/");
    await page.getByRole("button", { name: "新盤面" }).click();
    for (const [key, name] of [
        ["t", "雙生"],
        ["t", "異生"],
        ["t", "雙生"],
        ["i", "尖端向右或下"],
        ["i", "尖端向左或上"],
        ["r", "紅圓窗"],
        ["r", "藍方窗"],
        ["d", "差值"],
        ["r", "藍方窗"],
        ["d", "差值"],
    ] as const) {
        await page.keyboard.press(key);
        await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
    }
    const input = page.getByLabel("差值數字");
    await input.focus();
    await page.keyboard.press("t");
    await expect(input).toBeFocused();
    await expect(page.getByRole("button", { name: "差值", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
    );
});
