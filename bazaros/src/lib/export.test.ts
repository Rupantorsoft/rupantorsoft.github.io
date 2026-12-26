import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toCsv, toXlsx } from "./export";

describe("csv", () => {
  it("has a BOM, quotes when needed and keeps Bangla", () => {
    const csv = toCsv(["নাম", "টাকা"], [["রহিম, স্টোর", 1250.5], ['say "hi"', null]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('নাম,টাকা\r\n"রহিম, স্টোর",1250.5\r\n"say ""hi""",\r\n');
  });
});

describe("csv formulas", () => {
  it.each(['=HYPERLINK("http://x","y")', "+1+cmd|x", "-2+3+cmd", "@SUM(A1)", "\t=1"])("defuses %j", (v) => {
    expect(toCsv(["a"], [[v]]).split("\r\n")[1]).toMatch(/^"?'/);
  });
  it.each(["-50", "+8801711000001", "-1,200.50"])("leaves %j", (v) => expect(toCsv(["a"], [[v]])).not.toContain("'"));
  it("leaves numbers", () => expect(toCsv(["a"], [[-50]])).toContain("\r\n-50\r\n"));
});

describe("xlsx", () => {
  it("is a valid zip that a spreadsheet reader can open", () => {
    const bytes = toXlsx("বিক্রি", ["রসিদ", "মোট"], [["MAIN-AB12-000001", 362.5], ["<b>&", 0]]);
    expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]); // "PK"
    const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
    const path = join(dir, "t.xlsx");
    writeFileSync(path, bytes);
    // Python's zipfile checks every CRC; then read the sheet back.
    const out = execFileSync("python3", ["-I", "-c", `
import zipfile, sys, xml.dom.minidom as m
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
sheet = m.parseString(z.read("xl/worksheets/sheet1.xml"))
print("|".join(t.firstChild.data for t in sheet.getElementsByTagName("t")))
print("|".join(v.firstChild.data for v in sheet.getElementsByTagName("v")))
print(m.parseString(z.read("xl/workbook.xml")).getElementsByTagName("sheet")[0].getAttribute("name"))
`, path]).toString().trim().split("\n");
    expect(out).toEqual(["রসিদ|মোট|MAIN-AB12-000001|<b>&", "362.5|0", "বিক্রি"]);
  });
});
