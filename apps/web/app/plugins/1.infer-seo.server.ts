/**
 * og:title ve og:description yazmayan sayfada paylaşım metni sayfanın kendi başlığından gelir (önizleme robotları için, sunucuda).
 * Sayfa kendi görselini verdiyse X de onu gösterir; 1200×630 ölçüsü ve açıklaması yalnızca bizim görsellerimize aittir.
 */
export default defineNuxtPlugin({
  name: "infer-seo",
  setup() {
    injectHead().use({
      key: "infer-seo",
      hooks: {
        "tags:resolve": ({ tags }) => {
          const meta = (attr: "property" | "name", key: string) => tags.find((t) => t.tag === "meta" && t.props[attr] === key)?.props.content;
          const title = tags.find((t) => t.tag === "title")?.textContent;
          const text = meta("name", "description");
          const ogTitle = meta("property", "og:title") || title;
          const ogText = meta("property", "og:description") || text;
          const add = (attr: "property" | "name", key: string, content?: string) => {
            if (content && !meta(attr, key)) tags.push({ tag: "meta", props: { [attr]: key, content } });
          };
          add("property", "og:title", ogTitle);
          add("property", "og:description", ogText);
          add("name", "twitter:title", ogTitle);
          add("name", "twitter:description", ogText);

          const image = meta("property", "og:image");
          if (!image || image.includes("/og/")) return;
          for (let i = tags.length - 1; i >= 0; i--) {
            const key = tags[i]!.props.property || tags[i]!.props.name;
            if (key === "twitter:image") tags[i]!.props.content = image;
            else if (key === "og:image:width" || key === "og:image:height") tags.splice(i, 1);
            else if (/:image:alt$/.test(key || "") && ogTitle) tags[i]!.props.content = ogTitle;
          }
        },
      },
    });
  },
});
