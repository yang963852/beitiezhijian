// 旧地点接口把海外地点统一标为 overseas。按已核实的机构地址分组，
// 使用稳定的地点 ID，避免根据机构名称或缺失的坐标猜测国家。
export const overseasCountries = ["JP", "US", "FR"] as const;
export type OverseasCountry = (typeof overseasCountries)[number];

export const overseasCountryByPlace = new Map<string, OverseasCountry>([
  ["place-tokyo-national-museum", "JP"], // https://www.tnm.jp/modules/r_free_page/index.php?id=113-1&lang=en
  ["place-sannomaru-shozokan", "JP"], // https://shozokan.nich.go.jp/visit/access
  ["place-kyoto-national-museum", "JP"], // https://www.kyohaku.go.jp/eng/visit/access/
  ["place-taito-calligraphy-museum", "JP"], // https://www.taitogeibun.net/english/shodou/index.html
  ["place-eisei-bunko", "JP"], // https://www.eiseibunko.com/english/
  ["place-met-museum", "US"], // https://www.metmuseum.org/plan-your-visit
  ["place-aam-sanfrancisco", "US"], // https://about.asianart.org/contact-us/
  ["place-princeton-art-museum", "US"], // https://artmuseum.princeton.edu/visit/directions-parking
  ["place-bnf", "FR"], // https://www.bnf.fr/en/richelieu
]);
