# 学校コード引き

文部科学省の学校コード一覧60,285件を、都道府県、学校種、設置区分、学校名、所在地から探し、複数校のコードをまとめてコピーする日本語Webサービスです。

## 主な機能

- 47都道府県、13学校種、国立・公立・私立で絞り込み
- 学校名、所在地、郵便番号、13桁コードの端末内検索
- 現役校55,593件と廃止校4,692件を分離
- 廃止校から移行先コードを開く
- 最大8校の公開情報をブラウザ内へ保存し、タブ区切りでまとめてコピー

## データ生成

文部科学省の令和8年5月1日時点（暫定版）CSVを取得後、次の順で指定します。

```powershell
node scripts/build-data.mjs east.csv west.csv university.csv public/data
```

## 開発

```powershell
npm install
npx wrangler d1 migrations apply gakko-code --local
npm run dev
```

品質確認は`npm run release:check`、`npm run check`、`npm test`、`npm run build`で行います。

## 公開先

- Product: https://gakko-code.yhay81.com
- Official source: https://www.mext.go.jp/b_menu/toukei/mext_01087.html

MIT License. 文部科学省由来データの出典、加工、注意事項は[SOURCE.md](SOURCE.md)を参照してください。
