# SHISHA CAFE JAPAN (shisha-cafe.jp)

日本全国のシーシャカフェ・シーシャバーの検索サイト。GitHub Pages で静的ホスティング。

## 重要ルール

- **push前にユーザー確認を取る** — GitHub Pages に自動デプロイされるため、pushは必ずユーザーの承認後に行う
- **`.env` は絶対に上書き(`>`)しない** — 必ず追記(`>>`)で操作。過去にGoogleマップAPIキー消失事故あり
- **APIコストに注意** — Place Details API、Anthropic API は課金あり。全件再処理は避け、必要な分だけ処理する
- **既存UXを壊す変更は避ける** — SEO目的でも中間ページ等の動線悪化は不採用（Tier2エリアページ見送りの前例あり）
- **JS/CSSを変更したら参照側HTMLの `?v=` も必ず更新する** — 漏れると本番の返訪ユーザーだけ古い挙動になる（ローカル初回アクセスでは再現しないため気づけない）。生成ページ（`area/*` `feature/*`）の版はジェネレータ内のテンプレートに書かれているので、HTMLを直接直さずジェネレータを直して再生成する
- **店舗数の表記は「全国1,500店舗以上」で統一**（2026-12-24 に1,600→1,500へ変更。シーシャ提供を確認できない97店を外したため） — サイト・Note記事・X・スキルすべて横断。実数（現在約1,571店）に近いキリの良い下限＋「以上」。**手書きのコピー（meta description・OGP・見出し・記事本文）では具体的な件数を出さない**
  - **例外: データから自動生成される表示は実数でよい** — エリアLPの「おすすめ178店」、機能別LPの「全461店」、`search.html` の静的サマリー「全国1,432店舗を掲載」（`gen_top_shops.py:476`）が該当。**再生成のたびにデータへ自動追従するので陳腐化しない**うえ、AI検索・SEOでは具体的で更新日の明示された数字のほうが引用されやすいため。「1,500店舗以上」と矛盾するわけではなく粒度の違い（1,571は1,500以上）
  - 判断基準: **人が書いた文言か、データが生成した文言か**。前者は必ず「1,500店舗以上」

## プロジェクト構成

```
shops.json          — 全店舗データ（約1571店。手書きコピーの表記は「1,500店舗以上」で統一）
top-shops.json      — エリア別ランキング
search.js           — 店舗検索のメインロジック
script.js           — 共通スクリプト（店舗モーダル・ランキングのタブ等）
styles.css          — 共通スタイル。末尾の「新デザイン」の節が色・文字・カード等の正（上の古い指定を上書きする）（**トップページと guide.html は読み込まない**）
index.html          — トップページ（縦スワイプの4画面＋説明。件数とTOP3は gen_top_shops.py が埋め込む）
home.css / home.js  — トップページ専用。変更したら index.html の `?v=` を更新
images/band/        — 各ページ上部の景色の帯（city=検索 / bay=エリア・ランキング / shop=店舗 / seat=相談・その他）
images/home/        — トップの景色の絵（p=横長 / m=縦長。guide.html も seat・shop を使用）
                      ※ images/home・band の絵を差し替えたら、参照側（index.html のpreloadと本体・guide.html・styles.css）の画像 `?v=` も更新する。styles.css を直したら全ページの `styles.css?v=` も上げる
images/ogp/         — SNS共有用の画像7種（home / search / area / shop / ranking / guide / sommelier）。`scripts/gen_ogp.py` が images/home の景色から作る。絵を変えたら og:image / twitter:image に `?v=` を付けて更新（SNSはURL単位で覚えるため）。旧 `images/ogp*.png` は過去の投稿用に残す
guide.html          — シーシャガイド（全11章）
guide.css / guide.js — ガイド専用。変更したら guide.html の `?v=` を更新
search.html         — 店舗検索ページ
about.html          — 運営者情報（名義は「SHISHA CAFE JAPAN 運営事務局」。全ページのフッターからリンク）
area/               — エリア別LP 18ページ（gen_area_pages.py が生成）
feature/            — 機能・条件別LP（gen_feature_pages.py が生成。現在 non-nicotine の1枚）
shop/               — 店舗個別ページ（gen_shop_pages.py が生成。URLは `/shop/<CID>`）
docs/               — 内部ドキュメント（gitignored）
  roadmap.md        — ロードマップ・タスク管理
  update-flow.md    — 更新フロー仕様（運用手順・フィールドルール・スクリプト一覧）
  seo-plan.md       — SEO施策（エリアLP 第1弾12+第2弾6=18ページ）
  seo-bigword-plan.md — 「シーシャカフェ」検索意図・着地ページ整理（GSC診断）
  analytics-log.md  — GA4+SC 定期計測ログ
  analytics-auto-setup.md — GA4/GSCデータ自動取得のセットアップ手順
  tag-improvement.md — タグ精度向上
scripts/            — 運用スクリプト（gitignored）
.private/           — 機密情報（gitignored）
  notes.md          — ビジネス戦略・収益化メモ
  update_log.md     — 更新実行ログ
  oauth_client.json / analytics_token.json — GA4/GSC自動取得の認証（gitignored）
.venv-analytics/    — 自動取得スクリプト専用venv（gitignored）
```

### 色の決まり（2026-12-23 ノブさん指定）

- 橙色は **はっきりした `#eb9a30`（`--accent`）の1色だけ**。薄い橙色・ベージュ・茶色がかった文字色は使わない（枠線など目立たせない用途は可）
- 目立たせる文字は橙か白、補足の文字は**茶色みのない灰色**（`--text-muted`）。`styles.css` / `home.css` / `guide.css` の3つで値をそろえる

### 全ページ共通デザイン（2026-12-23 公開）

- 上部の景色は `styles.css` の `body::before` と body のクラス（`search-page` / `ranking-page` / `area-page` / `shop-page` / `feature-page` / `sommelier-page`）で切り替える。ランキングとエリアLPだけは、夜景が隠れないよう説明文の下に置く別指定（末尾の「夜景の帯」）
- カードの並び（店名→駅→紹介→設備）は CSS の `order` で変えている。HTMLの順番は元のまま
- **エリアLPの並び**（2026-12-24〜）: 区全体を載せる7ページ（渋谷・新宿・池袋・六本木・梅田・心斎橋・天神）は、中心の駅から1.2km以内を先に、残りを「◯◯区のほかのエリア」に分ける（`gen_area_pages.py` の `CENTERS` / `NEAR_KM`）。離れた店の店舗ページのパンくずは区名（`place_name()`）
- **検索ページの速度**（2026-12-24〜）: 注目店の最初の20件は `gen_top_shops.py` が `search.html` に埋め込む（`SEARCH_PICKS` マーカー。カードの形は `search.js` の `buildShopCard` とそろえる）。絞り込みは `shops.json` のデータで判定し、**該当店のカードだけを順に描く**。全件をDOMに作ってから隠す作りに戻さない（低性能スマホの再現で2.4秒かかっていた）
- **検索カードの営業時間・料金**（2026-12-24〜）: 「水曜 11:00〜翌7:00　目安 2,000〜3,000円」の1行（`search.js` の `buildCardInfo`）。**「今日」「営業中」とは書かない**（月次データで臨時休業等を反映できないため曜日で出す・ノブさん指定）。深夜は前日からの営業が続いていれば前日の曜日を出す。トップのランキング（`home.js` の `hours`）も同じ規則にそろえる（2026-12-24〜）。料金の短縮規則は `gen_top_shops.py` の `_card_price` と `search.js` の `cardPriceText` をそろえる
- 店舗モーダルの下端に「この店舗のページを見る」ボタンを固定表示（`/shop/` のある店だけ・`script.js` と `search.js` の `appendShopPageLink` は同じ内容にする）。モーダルの高さは `vh` でなく `dvh` と `100%` で決める（iPhone Safari のバーで見切れるため）
- 計測: `shop_page_click`（モーダル→店舗ページ）を新設し、店舗ページでも `shop_official_click` / `shop_phone_click` を送る（2026-12-23〜）
- フレーバー相談の結果は、会話を消して「ルナの提案」1〜3の一覧に切り替え、タップで `.mix-dialog`（ポップアップ）を開く。**解説が見切れないよう、iPhone Safari の表示高さ（390×664）で全レシピが収まる大きさ**にしてある

## 店舗データ更新フロー

詳細は `docs/update-flow.md` を参照。

### 月次フルフロー（既存更新 + 新規追加）
```
# ステップ1: 既存店舗の月次更新
# ※ Place Details は reviews無しの軽量マスク（Enterprise SKU）で取得しコストを抑制。
#   --update-tags を付けると reviews を取得し最上位 E+A SKU になるので月次では付けない（タグは手動）。
python3 scripts/refetch_places.py --dry-run --limit 10     # 差分傾向のサンプル確認（dry-runも課金対象。傾向確認は10件で足りる）
python3 scripts/refetch_places.py --apply                  # 実行（applyも差分表示+バックアップあり）

# ステップ2: 新規店舗の追加
python3 scripts/add_new_shops.py --dry-run                 # 確認（区・市・町名単位でIDs Only検索→未知IDだけ店名判定）
python3 scripts/add_new_shops.py --apply --skip-descriptions  # 追加（詳細+口コミを1回で取得。enrich_new_shops.py は不要）
# → 紹介文・AI 5タグ（Wi-Fi/電源/個室/ノンニコチン/シェア台）は Claude が手動作成（Anthropic API 不使用）

# ステップ2.5: ルールタグ導出（新規店の取りこぼし防止・API不要）
python3 scripts/infer_hours_tags.py                        # 24時間営業/深夜営業（argparse無し=即書き込み）
python3 scripts/infer_features_from_text.py --backup       # クレカ可/アルコール/フリードリンク等

# ステップ2.7: 紹介文と店舗データの食い違い点検（階数・営業時間・金額。API不要）
python3 scripts/check_descriptions.py                      # 候補が出たら紹介文を直す（営業時間が変わると紹介文だけ古く残るため）

# ステップ3: 出力の再生成（**gen_shop_pages.py を最初に**。2026-11-08〜）
python3 scripts/gen_shop_pages.py                          # 店舗個別ページ + shop-pages.json（口コミ数の変動で対象が増えるため必須）
python3 scripts/gen_top_shops.py                           # ランキング再生成（店舗ページへのリンクは shop/ の実在ページで判定）
python3 scripts/gen_area_pages.py                          # エリアLP18ページ再生成（同上）
python3 scripts/gen_feature_pages.py                       # 機能別LP再生成（店舗数・エリア件数が変わるため必須）
```

### 注意事項

- **データファイルのキーはCID**（Google Maps URL の `cid=` パラメータ）。位置ベースのインデックスは使わない
- **`add_new_shops.py` は `--skip-descriptions` を付ける**（2026-12-03 の改修で AI紹介文の自動生成自体を外したが、習慣として残す）
- **新規店の発見は `REGION_SEARCHES` の areas（区・市・町名）単位**（2026-12-03〜）。1地域1クエリ（最大60件）では店舗の多い地域で取りこぼしていた（総点検で254店漏れ）。dry-run に「⚠ 60件の上限に達したクエリ」が出たら、その地域をさらに細かく分けて areas に足す。シーシャ店でないIDは `data/discovery_rejected.json` に記録し180日は再取得しない。**掲載しないと決めた店は `shops_overrides.json` の `excluded`（CIDキー）に入れる**と再追加されない
- **シーシャの提供を確認できた店だけを掲載する**（2026-12-24 ノブさん決定）。店名・口コミ・公式サイト・SNSのプロフィールのどれかで確認する。紹介文（AI作成）は根拠にしない。新規追加時も確認できない店は載せず、`excluded` と `data/discovery_rejected.json` に入れる
- **紹介文・AIタグ（5種）は Anthropic API を使わず Claude が手動作成** — `generate_descriptions_ai.py` / `enrich_tags_ai.py` は実行しない（API課金回避）。口コミ・`data/description_contexts.json` を読んで執筆・判定し shops.json に直接記入
- **`gen_shop_pages.py` の対象は「口コミ500件以上＋データ充足」+ 需要実証済みの18店 + 個別指定（`REQUESTED_CIDS`・ノブさんの指定）** — 閾値を割った店のページは**消さない**（一度公開したURLを消すと404になり順位も失うため）。削除するのは shops.json から消えた店だけ
- **店舗ページへの内部リンク（2026-11-08〜）** — エリアLPのカード・ランキング（トップ／ranking）に「店舗ページを見る →」、店舗ページに「近くのシーシャカフェ・バー」（直線距離の近い5店）、モーダルに「この店舗のページを見る」。判定は `shop/` の実在ページ（ジェネレータ）と `shop-pages.json`（JS）。**URL検査で店舗ページが一度もクロールされていなかった**ための施策。カードのクリックはモーダルのまま、リンクだけページ遷移する（`area-page.js` / `script.js` で `a` 要素のクリックをモーダルに渡さない）
- **新規店はルールタグを取りこぼす** — `add_new_shops` は `infer_*` を呼ばない。新規追加後は `infer_hours_tags.py`（深夜営業等）・`infer_features_from_text.py`（クレカ可等）を必ず実行してから出力再生成する
- **紹介文に営業時間・階数・金額を書かない**（2026-12-24〜）。口コミが根拠でも店舗データと食い違いやすく、更新でも直らない。営業時間の表記は「13:00〜翌5:00」で統一（`script.js`・`search.js` の `clockRanges`、`gen_shop_pages.py` の `clock_ranges`）
- **口コミは Place Details API の place_id 経由で取得** — Text Search は誤マッチするため使わない
- **`shops_overrides.json`** で手動修正を保護（officialUrl, area, description）
- **`officialUrl` は Google の `websiteUri` に常に合わせる（always・2026-10-04〜）** — 店舗への案内「Googleマップを直せば月次更新で反映」と一致させるため。手動修正は `shops_overrides.json` で保護。月次更新で出る「officialUrl 乖離」一覧で、短縮URL（t.co）・リンク切れ・予約サイトに変わった店がないか確認し、必要なら overrides で是正する
- **`closedDay` は `hoursNote` から自動で導出する**（2026-12-23〜・`closed_day_from_hours()`）。Googleマップの営業時間を直せば月次更新で反映される。曜日を含まない手入力（「年始のみ」「不定休」等）は上書きしない。店舗からの申告値は `shops_overrides.json` にも登録して保護する
- **`access` の「駅」は鉄道駅・電停だけに付ける** — Google はバス停や港も駅として返すため、`enrich_station_access.py` の `BUS_STOPS` 等で「◯◯バス停」に直している。新規追加時に駅でない地点が「駅」になっていたら足す
- **`aggregateRating` の構造化データは出さない**（2026-12-23 全ページから削除）。評価は Google 由来で、レビュースニペットの「他サイトの評価を集約しない」に反するため。画面の★表示は残す
- **環境変数**: `GOOGLE_MAPS_API_KEY`（Places API）、`ANTHROPIC_API_KEY`（AI判定・紹介文）、`GA4_PROPERTY_ID`/`GSC_SITE_URL`（アクセス解析自動取得）
- **APIキーのフォールバック**: スクリプトは `GOOGLE_PLACES_API_KEY` を優先、未設定なら `GOOGLE_MAPS_API_KEY` を使用。`.env` には `GOOGLE_MAPS_API_KEY` のみ入れておけば両方で動く

## スクリプト一覧（scripts/、gitignored）

| スクリプト | 用途 | API課金 |
|---|---|---|
| `refetch_places.py` | 既存店舗の情報再取得+コンテキスト構築+タグ判定 | Google Places, Anthropic |
| `add_new_shops.py` | 新規店舗の発見・追加＋口コミ・コンテキスト取得（区・市単位検索・2026-12-03 改修） | Google Places, Routes |
| `enrich_new_shops.py` | 旧フローの口コミ取得（**月次では不要**。コンテキスト未取得の店があるときだけ） | Google Places |
| `enrich_tags_ai.py` | AIタグ判定（Anthropic・**不使用**／Claudeが手動判定） | Anthropic |
| `generate_descriptions_ai.py` | AI紹介文生成（Anthropic・**不使用**／Claudeが手動作成） | Anthropic |
| `infer_hours_tags.py` | hoursNoteから24時間営業/深夜営業を導出（argparse無し=即書き込み） | なし |
| `infer_features_from_text.py` | 口コミ/公式/paymentからクレカ可/アルコール等を推定 | なし |
| `check_descriptions.py` | 紹介文と住所の階数・営業時間の食い違いを点検（読み取りのみ） | なし |
| `enrich_station_access.py` | 最寄り駅+徒歩時間 | Google Routes |
| `gen_top_shops.py` | ランキング再生成 + HTML埋め込み | なし |
| `gen_area_pages.py` | エリアLP（18ページ）+ sitemap 再生成 | なし |
| `gen_feature_pages.py` | 機能・条件別LP（`FEATURE_DEFS` に定義）+ sitemap 再生成。`gen_area_pages.py` の関数を import して再利用 | なし |
| `gen_shop_pages.py` | 店舗個別ページ `/shop/<CID>` + sitemap 再生成。`gen_area_pages.py` の関数を import して再利用 | なし |
| `fetch_analytics.py` | GA4+Search Console データ自動取得（手動ZIP不要。専用venv `.venv-analytics/` で実行） | なし（無料API） |

## ランキング事前レンダリング

`gen_top_shops.py` は `top-shops.json` の生成に加え、ランキングHTMLを `ranking.html` / `index.html` に直接埋め込む。これにより:
- クローラーがランキング内容をインデックス可能（SEO改善）
- 「読み込み中…」なしで即時表示
- `script.js` にはタブ切り替えとモーダル表示のイベントハンドラのみ残し、HTMLの二重管理を回避

「ランキングの決め方」（`ranking.html` の `#how`・手書き）は `shop_score()` と `diversity_top_n()` の説明。計算を変えたらここと `about.html` も直す。

**pre-commit hook** により、`shops.json` をコミットすると `gen_top_shops.py` が自動実行される。

## トップページ（2026-12-23 リニューアル「街から、席まで」）

画面を縦にスワイプして **探す → エリア → ランキング → フレーバー** の4画面を切り替え、5枚目に「シーシャとは」・エリア別ページ・20歳未満の注意書き・フッターを置く。

- `gen_top_shops.py` が `HOME_AREAS`（ピンの高さと件数・街の件数）と `RANKING_PRERENDER`（TOP3）を埋め込む。**マーカーの中を手で直さない**。街の一覧は `HOME_TOWNS`、件数はエリアLPと同じ条件（`AREA_DEFS`）
- TOP3のカードはリンク先が店舗ページ、押すとモーダル（`home.js` が `window.openShopModal` を呼ぶ）。店舗ページでは `shop_official_click` を計測していないため、モーダルをやめるとKPIが見かけ上減る
- `home.css` の `.shop-modal*` は `styles.css` の写し。**片方を変えたらもう片方も直す**
- 検索欄は `/search?keyword=`、「現在地から探す」は `/search?nearby=1`（どちらも `search.js` が受け取る）

## シーシャガイド（guide.html・2026-12-23 本番用ファイル作成）

- **章の順番は目次と本文で必ず一致させる**（目次の印が上下に飛ぶと、どこを読んでいるか分からなくなる）。章を足すときは、目次・`.ch` の番号と総数・`.seg` の目盛りの数・`#no` の初期値をそろえる
- **FAQの回答を直したら、画面と `FAQPage` 構造化データの両方を直す**（同じ文にする）
- 料金と時間の目安は、シーシャ1台 1,500〜3,500円・1台 1〜2時間で統一。章の見出しIDと `#price` は他ページから参照されるので変えない
- 葉の種類の章は折りたたみを使わない（▶が多いと分かりづらいため）

## 機能・条件別LP（`/feature/`・2026-07-26 新設）

エリアLP（`/area/` = 場所軸）に対し、`/feature/` は **設備・条件軸**の着地ページ。`scripts/gen_feature_pages.py` の `FEATURE_DEFS` にスラッグ・解説文・FAQを定義して生成する。

**構成**: H1＋解説 → 「エリアから探す」（`.area-grid` のリンク5枚。トップページと同一UI）→ よくある質問（FAQPage JSON-LD）→ 関連リンクカード

- **店舗一覧は載せない**。地域での絞り込みは `/search?area=<rid>&feature=<tag>` に受け渡す（全件載せると 462店で約1.3MB になるため）
- 構造化データは `BreadcrumbList` と `FAQPage` のみ。**店舗一覧を出さないので `CollectionPage` は付けない**（可視コンテンツと一致させるGoogleの要件）
- CSSは `area-*` / `guide-*` の既存クラスを流用。追加したのは `.guide-entry--nav`（他ページ誘導の矢印を→にする）だけ

**背景**: GSC分析（2026-07-26）で「シーシャ ニコチンなし」等のノンニコチン系クエリ10変種すべてが**掲載順位1.0でクリック0**と判明。着地が `/area/osaka` で、全国区の情報質問に対する意図ミスマッチを起こしていた。詳細は `docs/seo-plan.md` の Tier 2.5。

**検索ページの `?feature=`**: `search.js` の `getInitialFeatures()` が `FEATURE_CATEGORIES` の許可リストで検証して適用する。`?area=` との併用可。絞り込み条件のURL共有にも使える。
