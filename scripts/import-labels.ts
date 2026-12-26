// Optional development tool. Private input and output stay outside the package.
import { readSheet } from "read-excel-file/universal-single-thread";
import { z } from "zod";
import {
  getStatus,
  statuses,
  withStatusLabels,
} from "../src/reference/index.js";

const path = Bun.argv[2];
if (!path) throw new Error("Supply the local HFD status workbook path.");
const sheet = await readSheet(await Bun.file(path).arrayBuffer(), {
  trim: false,
});
const row = z.tuple([
  z.int(),
  z.string(),
  z.string(),
  z.string(),
  z.int().nullable(),
  z.int().nullable(),
]);
const labels = sheet.slice(1).map((entry, index) => {
  const parsed = row.safeParse(entry);
  if (!parsed.success)
    throw new Error("Unexpected columns in status row " + (index + 2));
  const [code, labelHe, shortLabelHe, description, stage, secondStage] =
    parsed.data;
  if (stage !== secondStage || stage !== getStatus(code)?.epostStage) {
    throw new Error(
      "Review unknown code or inconsistent E-Post stage at row " + (index + 2),
    );
  }
  return { code, labelHe, shortLabelHe, description };
});
if (labels.length !== statuses.all.length)
  throw new Error("Status count changed. Review the catalog.");
withStatusLabels(labels);
await Bun.write(
  new URL("../.local/status-labels.json", import.meta.url),
  JSON.stringify(labels, null, 2) + "\n",
);
console.log(
  "Verified and saved " + labels.length + " private label sets under .local/.",
);
