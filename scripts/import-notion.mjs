// Notion のデータベースから直近 1 週間に更新されたページを Markdown として書き出す。
// もとは ega4432/notion-to-markdown-action の処理で、このリポジトリに取り込んだもの。
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@notionhq/client";
import { slug } from "github-slugger";
import { dump } from "js-yaml";
import { NotionToMarkdown } from "notion-to-md";
import { format } from "prettier";
import { queryLatestPages } from "./notion.mjs";

const {
  NOTION_API_KEY: auth,
  NOTION_DATABASE_ID: databaseId,
  OUTPUT_PATH: outDir = "./src/content/blog",
  GITHUB_OUTPUT: githubOutput
} = process.env;

const FILENAME_PROPERTY = "slug";

const plainText = (richText) => richText.map((t) => t.plain_text).join(" ");

const toFrontmatter = (page) => {
  const frontmatter = {
    createdAt: page.created_time,
    updatedAt: page.last_edited_time
  };

  for (const [name, value] of Object.entries(page.properties)) {
    switch (value.type) {
      case "checkbox":
        frontmatter[name] = value.checkbox;
        break;
      case "date": {
        const { start = "", end } = value.date ?? {};
        frontmatter[name] = end ? `${start} -> ${end}` : start;
        break;
      }
      case "number":
        frontmatter[name] = value.number ?? "";
        break;
      case "multi_select":
        frontmatter[name] = value.multi_select.map((v) => v.name);
        break;
      case "rich_text":
        frontmatter[name] = plainText(value.rich_text);
        break;
      case "status":
        frontmatter[name] = value.status?.name ?? "";
        break;
      case "title":
        frontmatter.title = plainText(value.title);
        break;
      case "url":
        frontmatter[name] = value.url ?? "";
        break;
    }
  }

  return frontmatter;
};

const toMarkdown = async (n2m, page) => {
  const frontmatter = toFrontmatter(page);
  const name = frontmatter[FILENAME_PROPERTY];
  const filename = slug(typeof name === "string" ? name : frontmatter.title);
  const blocks = await n2m.pageToMarkdown(page.id, 2);
  const { parent = "" } = n2m.toMarkdownString(blocks);
  const matter = dump(frontmatter, { forceQuotes: true });
  const body = await format(["---", matter, "---", parent].join("\n"), {
    parser: "markdown"
  });

  return { filename, body };
};

if (!auth || !databaseId) {
  throw new Error("NOTION_API_KEY and NOTION_DATABASE_ID are required.");
}

const client = new Client({ auth });
const n2m = new NotionToMarkdown({ notionClient: client });
const pages = await queryLatestPages(client, databaseId);

// 途中で失敗したときに中途半端な状態を残さないよう、全件変換してから書き込む
const files = [];
for (const page of pages) {
  const file = await toMarkdown(n2m, page);
  if (file.filename) files.push(file);
}

await mkdir(outDir, { recursive: true });
for (const { filename, body } of files) {
  await writeFile(path.join(outDir, `${filename}.md`), body);
  console.log(`Created: ${filename}.md`);
}

console.log(`Imported ${files.length} file(s).`);
if (githubOutput) {
  await appendFile(githubOutput, `files_count=${files.length}\n`);
}
