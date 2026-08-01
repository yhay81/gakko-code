# Product metrics

D1にはランダム端末IDのSHA-256、許可済みイベント名、QAフラグ、時刻だけを35日保持します。

許可イベントは`visited`、`prefecture_selected`、`searched`、`no_result`、`status_changed`、`saved`、`copied`、`migration_opened`、`returned`です。

検索語、都道府県、学校種、設置区分、学校コード、学校名、所在地、郵便番号、保存内容をイベント表へ保存しません。自動確認はQAとして分離し、実利用者へ数えません。

```powershell
npm run metrics
```
