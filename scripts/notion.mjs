import { isFullPage, iteratePaginatedAPI } from "@notionhq/client";

/** データベースから直近 1 週間に更新されたページを取得する */
export const queryLatestPages = async (client, databaseId) => {
  // @notionhq/client v5 では database ではなく data source に対してクエリする
  const { data_sources: dataSources } = await client.databases.retrieve({
    database_id: databaseId
  });

  const pages = [];
  for (const { id } of dataSources) {
    for await (const page of iteratePaginatedAPI(client.dataSources.query, {
      data_source_id: id,
      filter: {
        timestamp: "last_edited_time",
        last_edited_time: { past_week: {} }
      }
    })) {
      if (isFullPage(page)) pages.push(page);
    }
  }

  return pages;
};
