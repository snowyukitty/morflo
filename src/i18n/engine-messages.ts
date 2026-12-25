/**
 * The engine reports in English. These are its sentences in the other languages,
 * by their English wording. Words in braces stand for values the engine fills in.
 * A test reads the engine's source and fails when a sentence is missing here.
 */
export const engineMessages: Readonly<Record<string, { ja: string; "zh-Hant": string }>> = {
  "Add no more than {MAX_FILES_PER_ADD} files at once.": {
    ja: "一度に追加できるのは {MAX_FILES_PER_ADD} 件までです。",
    "zh-Hant": "一次最多加入 {MAX_FILES_PER_ADD} 個檔案。",
  },
  "File inspection stopped": {
    ja: "ファイルの確認が止まりました",
    "zh-Hant": "檔案檢查中斷了",
  },
  "Restart Morflo and add the files again.": {
    ja: "Morflo を再起動して、もう一度ファイルを追加してください。",
    "zh-Hant": "請重新啟動 Morflo，再加入一次檔案。",
  },
  "Poster frames are available only for video sources.": {
    ja: "1 コマの表示は動画だけで使えます。",
    "zh-Hant": "只有影片能顯示單格畫面。",
  },
  "This video's duration is unavailable for preview.": {
    ja: "動画の長さが分からないため、プレビューできません。",
    "zh-Hant": "無法得知影片長度，所以不能預覽。",
  },
  "Choose a preview time inside the source video.": {
    ja: "動画の長さの中から時間を選んでください。",
    "zh-Hant": "請選擇影片長度以內的時間。",
  },
  "Moment strips are available only for video sources.": {
    ja: "場面の一覧は動画だけで使えます。",
    "zh-Hant": "只有影片能顯示畫面列。",
  },
  "This video's duration is unavailable for a moment strip.": {
    ja: "動画の長さが分からないため、場面を並べられません。",
    "zh-Hant": "無法得知影片長度，所以不能列出畫面。",
  },
  "This video does not have a usable duration for a moment strip.": {
    ja: "動画の長さが正しくないため、場面を並べられません。",
    "zh-Hant": "影片長度不正確，所以不能列出畫面。",
  },
  "Image thumbnails are available only for image sources.": {
    ja: "縮小表示は画像だけで使えます。",
    "zh-Hant": "只有圖片能顯示縮圖。",
  },
  "Choose a preview range inside the source video.": {
    ja: "動画の長さの中から範囲を選んでください。",
    "zh-Hant": "請選擇影片長度以內的範圍。",
  },
  "The output preview is no longer available": {
    ja: "変換後のファイルをプレビューできなくなりました",
    "zh-Hant": "成品已經無法預覽",
  },
  "The output may have been moved or deleted.": {
    ja: "移動または削除された可能性があります。",
    "zh-Hant": "檔案可能已被移走或刪除。",
  },
  "Morflo will preview only the output file it created.": {
    ja: "プレビューできるのは Morflo が作ったファイルだけです。",
    "zh-Hant": "Morflo 只預覽自己做出的檔案。",
  },
  "This animated output is too large for an in-app preview": {
    ja: "動く画像が大きすぎて、ここではプレビューできません",
    "zh-Hant": "這個動態成品太大，無法在這裡預覽",
  },
  "The completed file is safe. Reveal it in your folder to open it normally.": {
    ja: "ファイルは無事に保存されています。フォルダーから開いてください。",
    "zh-Hant": "成品已經存好，請從資料夾開啟。",
  },
  "The output preview could not be loaded": {
    ja: "変換後のプレビューを読み込めませんでした",
    "zh-Hant": "無法載入成品預覽",
  },
  "Reveal the completed file to open it normally.": {
    ja: "フォルダーで表示して、そこから開いてください。",
    "zh-Hant": "請在資料夾中顯示後開啟。",
  },
  "The converted file is no longer available": {
    ja: "変換後のファイルが見つかりません",
    "zh-Hant": "找不到轉檔後的檔案",
  },
  "It may have been moved or deleted after conversion.": {
    ja: "変換したあとに、移動または削除された可能性があります。",
    "zh-Hant": "轉檔後可能被移走或刪除了。",
  },
  "Morflo will only reveal the output file it created.": {
    ja: "表示できるのは Morflo が作ったファイルだけです。",
    "zh-Hant": "Morflo 只會顯示自己做出的檔案。",
  },
  "The output folder could not be opened": {
    ja: "保存先のフォルダーを開けませんでした",
    "zh-Hant": "無法開啟儲存資料夾",
  },
  "Open the destination folder manually from your file manager.": {
    ja: "エクスプローラーなどから、保存先のフォルダーを直接開いてください。",
    "zh-Hant": "請從檔案總管自行開啟儲存資料夾。",
  },
  "The converted file does not have a revealable parent folder.": {
    ja: "変換後のファイルの保存先フォルダーを表示できません。",
    "zh-Hant": "無法顯示成品所在的資料夾。",
  },
  "Preview stopped": { ja: "プレビューを止めました", "zh-Hant": "預覽已停止" },
  "Nothing was saved and the source stayed untouched.": {
    ja: "何も保存していません。元のファイルも変わっていません。",
    "zh-Hant": "沒有儲存任何檔案，原檔也沒有被更動。",
  },
  "Check the conversion settings": {
    ja: "変換の設定を確認してください",
    "zh-Hant": "請檢查轉檔設定",
  },
  "This step needs a local media engine": {
    ja: "この操作には変換エンジンが必要です",
    "zh-Hant": "這一步需要影音引擎",
  },
  "Morflo's built-in engine converts images. Install a compatible FFmpeg build or choose an engine folder in Diagnostics for video, GIF and AVIF.":
    {
      ja: "内蔵エンジンで変換できるのは画像です。動画、GIF、AVIF を使うには、対応する FFmpeg を入れるか、「エンジンの状態」でフォルダーを選んでください。",
      "zh-Hant":
        "內建引擎可以轉換圖片。影片、GIF 和 AVIF 需要安裝相容的 FFmpeg，或在「引擎狀態」選擇引擎資料夾。",
    },
  "Choose a folder that contains ffmpeg and ffprobe.": {
    ja: "ffmpeg と ffprobe が入っているフォルダーを選んでください。",
    "zh-Hant": "請選擇放有 ffmpeg 和 ffprobe 的資料夾。",
  },
  "Packaged media engine could not be verified": {
    ja: "付属の変換エンジンを確認できませんでした",
    "zh-Hant": "無法確認附帶的影音引擎",
  },
  "This Morflo package cannot use its media engine. Choose a session engine or install a corrected package.":
    {
      ja: "この Morflo に付属のエンジンは使えません。別のエンジンを選ぶか、修正版を入れてください。",
      "zh-Hant": "這份 Morflo 附帶的引擎無法使用。請另選引擎，或安裝修正版。",
    },
  "Media engine capability check failed": {
    ja: "変換エンジンの機能を確認できませんでした",
    "zh-Hant": "無法確認影音引擎的功能",
  },
  "The detected FFmpeg build could not report its available codecs and filters.": {
    ja: "見つかった FFmpeg から、使えるコーデックとフィルターの情報を得られませんでした。",
    "zh-Hant": "找到的 FFmpeg 無法回報可用的編碼和濾鏡。",
  },
  "A compatible local media engine was not found.": {
    ja: "使える変換エンジンが見つかりませんでした。",
    "zh-Hant": "找不到可用的影音引擎。",
  },
  "The detected FFmpeg build is missing {feature}.": {
    ja: "見つかった FFmpeg には {feature} がありません。",
    "zh-Hant": "找到的 FFmpeg 缺少 {feature}。",
  },
  "WebP encoder": { ja: "WebP エンコーダー", "zh-Hant": "WebP 編碼器" },
  "MP4 muxer, libx264, AAC encoder, and scale filter": {
    ja: "MP4 の書き出し、libx264、AAC エンコーダー、サイズ変更フィルター",
    "zh-Hant": "MP4 封裝、libx264、AAC 編碼器和縮放濾鏡",
  },
  "WebM muxer, VP9, Opus, and scale filter": {
    ja: "WebM の書き出し、VP9、Opus、サイズ変更フィルター",
    "zh-Hant": "WebM 封裝、VP9、Opus 和縮放濾鏡",
  },
  "GIF/PNG encoders plus palette, scale, and frame-rate filters": {
    ja: "GIF と PNG のエンコーダー、パレット、サイズ変更、フレーム数のフィルター",
    "zh-Hant": "GIF 和 PNG 編碼器，以及色盤、縮放和影格率濾鏡",
  },
  "Conversion plan is empty": {
    ja: "変換の内容がありません",
    "zh-Hant": "沒有可執行的轉檔內容",
  },
  "Restart Morflo and try this conversion again.": {
    ja: "Morflo を再起動して、もう一度変換してください。",
    "zh-Hant": "請重新啟動 Morflo，再轉檔一次。",
  },
  "Conversion process was interrupted": {
    ja: "変換が途中で止まりました",
    "zh-Hant": "轉檔中斷了",
  },
  "Morflo could not finish the converted file.": {
    ja: "変換後のファイルを仕上げられませんでした。",
    "zh-Hant": "Morflo 無法完成成品。",
  },
  "Morflo's built-in image engine stopped unexpectedly.": {
    ja: "内蔵の画像エンジンが予期せず止まりました。",
    "zh-Hant": "內建圖片引擎意外停止了。",
  },
  "Conversion could not start": { ja: "変換を始められませんでした", "zh-Hant": "無法開始轉檔" },
  "The local media engine could not start this job.": {
    ja: "変換エンジンを起動できませんでした。",
    "zh-Hant": "影音引擎無法開始這個工作。",
  },
  "Conversion progress is unavailable": {
    ja: "変換の進み具合が分かりません",
    "zh-Hant": "無法取得轉檔進度",
  },
  "The local engine did not provide its progress channel.": {
    ja: "変換エンジンから進み具合を受け取れませんでした。",
    "zh-Hant": "引擎沒有提供進度資訊。",
  },
  "Conversion diagnostics are unavailable": {
    ja: "変換の診断情報がありません",
    "zh-Hant": "無法取得轉檔診斷資訊",
  },
  "The local engine did not provide its diagnostic channel.": {
    ja: "変換エンジンから診断情報を受け取れませんでした。",
    "zh-Hant": "引擎沒有提供診斷資訊。",
  },
  "The local media engine stopped unexpectedly.": {
    ja: "変換エンジンが予期せず止まりました。",
    "zh-Hant": "影音引擎意外停止了。",
  },
  "The converted output could not be verified": {
    ja: "変換後のファイルを確認できませんでした",
    "zh-Hant": "無法確認轉檔後的成品",
  },
  "Morflo removed the incomplete temporary result and did not publish it.": {
    ja: "不完全な一時ファイルは消しました。何も保存していません。",
    "zh-Hant": "Morflo 已清除不完整的暫存檔，沒有存出成品。",
  },
  "Not enough free space": { ja: "空き容量が足りません", "zh-Hant": "可用空間不足" },
  "Free some space or choose another output folder, then try again.": {
    ja: "空き容量を増やすか、別の保存先を選んでから、もう一度試してください。",
    "zh-Hant": "請清出空間或改選其他資料夾，再試一次。",
  },
  "The output could not be written": {
    ja: "変換後のファイルを書き込めませんでした",
    "zh-Hant": "無法寫入成品",
  },
  "Check the destination permissions or choose another folder.": {
    ja: "保存先のアクセス権を確認するか、別のフォルダーを選んでください。",
    "zh-Hant": "請檢查儲存位置的權限，或改選其他資料夾。",
  },
  "The required codec is unavailable": {
    ja: "必要なコーデックがありません",
    "zh-Hant": "缺少需要的編碼",
  },
  "The detected local media engine cannot create this result.": {
    ja: "見つかった変換エンジンでは、この形式を作れません。",
    "zh-Hant": "找到的影音引擎做不出這種成品。",
  },
  "The source could not be decoded": {
    ja: "元のファイルを読み取れませんでした",
    "zh-Hant": "無法解讀原檔",
  },
  "The file appears incomplete or damaged.": {
    ja: "ファイルが途中で切れているか、壊れているようです。",
    "zh-Hant": "檔案似乎不完整或已損壞。",
  },
  "Conversion did not finish": { ja: "変換が終わりませんでした", "zh-Hant": "轉檔沒有完成" },
  "The local media engine stopped before a valid output was ready.": {
    ja: "正しいファイルができる前に、変換エンジンが止まりました。",
    "zh-Hant": "影音引擎在做好成品前就停止了。",
  },
  "Needs a local media engine with Morflo's validated AV1 encoder.": {
    ja: "Morflo で確認ずみの AV1 エンコーダーを備えた変換エンジンが必要です。",
    "zh-Hant": "需要具備 Morflo 驗證過的 AV1 編碼器的影音引擎。",
  },
  "Needs a local media engine. Morflo's built-in engine converts images only.": {
    ja: "変換エンジンが必要です。内蔵エンジンで変換できるのは画像だけです。",
    "zh-Hant": "需要影音引擎，內建引擎只能轉換圖片。",
  },
  "Available from Morflo's built-in image engine.": {
    ja: "内蔵の画像エンジンで使えます。",
    "zh-Hant": "內建圖片引擎就能使用。",
  },
  "Morflo built-in image engine": {
    ja: "Morflo 内蔵の画像エンジン",
    "zh-Hant": "Morflo 內建圖片引擎",
  },
  "This output is unavailable": {
    ja: "この形式には変換できません",
    "zh-Hant": "無法輸出這種格式",
  },
  "Conversion canceled": { ja: "変換を中止しました", "zh-Hant": "轉檔已取消" },
  "Not safe to start": { ja: "安全に始められません", "zh-Hant": "沒辦法安全開始" },
  "Windows did not let Morflo keep control of the encoder, so nothing was started. If another program opened Morflo, open it from the Start menu and try again.":
    {
      ja: "Windows がエンコーダーの管理を許可しなかったため、何も始めていません。ほかのプログラムから Morflo を開いた場合は、スタートメニューから開いて、もう一度お試しください。",
      "zh-Hant":
        "Windows 不讓 Morflo 掌控編碼器，所以什麼都沒有開始。如果 Morflo 是由別的程式開啟的，請改從「開始」功能表開啟再試一次。",
    },
  "Morflo is closing. Nothing was started.": {
    ja: "Morflo を終了しているため、変換は始まっていません。",
    "zh-Hant": "Morflo 正在關閉，轉檔沒有開始。",
  },
  "The source stayed untouched and the temporary output was removed.": {
    ja: "元のファイルは変わっていません。一時ファイルは消しました。",
    "zh-Hant": "原檔沒有被更動，暫存檔也已清除。",
  },
  "This image could not be opened": {
    ja: "この画像を開けませんでした",
    "zh-Hant": "無法開啟這張圖片",
  },
  "This image could not be read": {
    ja: "この画像を読み込めませんでした",
    "zh-Hant": "無法讀取這張圖片",
  },
  "This image could not be decoded": {
    ja: "この画像を読み取れませんでした",
    "zh-Hant": "無法解讀這張圖片",
  },
  "This image is too large for Morflo's built-in engine": {
    ja: "内蔵エンジンには大きすぎる画像です",
    "zh-Hant": "這張圖片對內建引擎來說太大了",
  },
  "Install a compatible FFmpeg build, or choose an engine folder in Diagnostics, to convert images this large.":
    {
      ja: "この大きさの画像を変換するには、対応する FFmpeg を入れるか、「エンジンの状態」でフォルダーを選んでください。",
      "zh-Hant": "要轉換這麼大的圖片，請安裝相容的 FFmpeg，或在「引擎狀態」選擇引擎資料夾。",
    },
  "The file appears incomplete, damaged, or in a form Morflo's built-in engine cannot read.": {
    ja: "ファイルが途中で切れているか、壊れているか、内蔵エンジンでは読めない形式のようです。",
    "zh-Hant": "檔案似乎不完整、已損壞，或是內建引擎讀不懂的格式。",
  },
  "The converted image could not be written": {
    ja: "変換後の画像を書き込めませんでした",
    "zh-Hant": "無法寫入轉檔後的圖片",
  },
  "Try the conversion again or choose another output folder.": {
    ja: "もう一度変換するか、別の保存先を選んでください。",
    "zh-Hant": "請再轉檔一次，或改選其他資料夾。",
  },
  "Enter a scale percentage between 1 and 400.": {
    ja: "割合は 1 から 400 の間で入力してください。",
    "zh-Hant": "請輸入 1 到 400 之間的縮放比例。",
  },
  "Scale percentage must be between 1 and 400.": {
    ja: "割合は 1 から 400 の間にしてください。",
    "zh-Hant": "縮放比例必須在 1 到 400 之間。",
  },
  "This size is too large for the built-in engine. Choose smaller dimensions.": {
    ja: "内蔵エンジンには大きすぎます。もっと小さい寸法を選んでください。",
    "zh-Hant": "這個尺寸對內建引擎來說太大了，請選小一點。",
  },
  "Enter an output {label}.": {
    ja: "変換後の{label}を入力してください。",
    "zh-Hant": "請輸入輸出的{label}。",
  },
  "Output {label} must be between 1 and 32,768 pixels.": {
    ja: "変換後の{label}は 1 から 32,768 px の間にしてください。",
    "zh-Hant": "輸出的{label}必須在 1 到 32,768 px 之間。",
  },
  width: { ja: "幅", "zh-Hant": "寬度" },
  height: { ja: "高さ", "zh-Hant": "高度" },
  "This picture is too large for WebP": {
    ja: "WebP には大きすぎる画像です",
    "zh-Hant": "這張圖片超過 WebP 的尺寸上限",
  },
  "WebP stops at 16,383 pixels on each side. Choose JPEG or PNG, or set a smaller size.": {
    ja: "WebP は縦横それぞれ 16,383 px までです。JPEG か PNG を選ぶか、寸法を小さくしてください。",
    "zh-Hant": "WebP 每邊最多 16,383 px。請改用 JPEG 或 PNG，或縮小尺寸。",
  },
  "Morflo cannot write to this folder": {
    ja: "このフォルダーには保存できません",
    "zh-Hant": "無法寫入這個資料夾",
  },
  "Choose another output folder or update its permissions.": {
    ja: "別の保存先を選ぶか、アクセス権を変更してください。",
    "zh-Hant": "請改選其他資料夾，或調整它的權限。",
  },
  "Choose a valid six-digit background color.": {
    ja: "背景色は 6 桁の色コードで指定してください。",
    "zh-Hant": "請輸入正確的六位數背景色碼。",
  },
  "The preview was larger than Morflo allows": {
    ja: "プレビューが大きすぎて表示できません",
    "zh-Hant": "預覽超過 Morflo 的大小限制",
  },
  "The file itself is unaffected and remains available.": {
    ja: "ファイルそのものに問題はなく、そのまま使えます。",
    "zh-Hant": "檔案本身不受影響，仍可使用。",
  },
  "This conversion is not running": {
    ja: "この変換は動いていません",
    "zh-Hant": "這個轉檔沒有在執行",
  },
  "The job may already have finished or been removed.": {
    ja: "すでに終わったか、リストから外された可能性があります。",
    "zh-Hant": "可能已經完成或被移除了。",
  },
  "No completed output is available": {
    ja: "完了したファイルがありません",
    "zh-Hant": "還沒有完成的成品",
  },
  "Convert this file successfully before revealing it.": {
    ja: "変換が終わると、フォルダーで表示できます。",
    "zh-Hant": "請先成功轉檔，才能在資料夾中顯示。",
  },
  "Cancel this conversion before removing it from the session.": {
    ja: "リストから外す前に、変換を中止してください。",
    "zh-Hant": "請先取消轉檔，再從清單移除。",
  },
  "Cancel active conversions before clearing the session.": {
    ja: "リストを空にする前に、動いている変換を中止してください。",
    "zh-Hant": "請先取消進行中的轉檔，再清空清單。",
  },
  "This conversion is already queued or running.": {
    ja: "この変換は、すでに待機中か実行中です。",
    "zh-Hant": "這個轉檔已經在等候或執行中。",
  },
  "This file is not supported": {
    ja: "このファイルには対応していません",
    "zh-Hant": "不支援這個檔案",
  },
  "Choose a supported image or video file.": {
    ja: "対応している画像か動画を選んでください。",
    "zh-Hant": "請選擇支援的圖片或影片。",
  },
  "The conversion queue stopped": {
    ja: "変換の順番待ちが止まりました",
    "zh-Hant": "轉檔排程停止了",
  },
  "Restart Morflo and try again.": {
    ja: "Morflo を再起動して、もう一度試してください。",
    "zh-Hant": "請重新啟動 Morflo 再試一次。",
  },
  "The temporary output was not published.": {
    ja: "一時ファイルは保存していません。",
    "zh-Hant": "暫存檔沒有存成成品。",
  },
  "The local job queue is unavailable": {
    ja: "変換の順番待ちが使えません",
    "zh-Hant": "無法使用轉檔排程",
  },
  "Restart Morflo and try the conversion again.": {
    ja: "Morflo を再起動して、もう一度変換してください。",
    "zh-Hant": "請重新啟動 Morflo，再轉檔一次。",
  },
  "The preview is unavailable": { ja: "プレビューを使えません", "zh-Hant": "無法使用預覽" },
  "Conversion still works without a preview.": {
    ja: "プレビューがなくても変換できます。",
    "zh-Hant": "沒有預覽也能轉檔。",
  },
  "This preview took too long": {
    ja: "プレビューに時間がかかりすぎました",
    "zh-Hant": "預覽花太久時間了",
  },
  "You can still convert the file. Its size will be measured then.": {
    ja: "このまま変換できます。大きさはそのとき測ります。",
    "zh-Hant": "還是可以轉檔，到時會測量檔案大小。",
  },
  "Previews before saving are available for images.": {
    ja: "保存前に試せるのは画像だけです。",
    "zh-Hant": "只有圖片可以在存檔前預覽。",
  },
  "The preview could not be measured": {
    ja: "プレビューの大きさを測れませんでした",
    "zh-Hant": "無法測量預覽的大小",
  },
  "The preview could not be shown": {
    ja: "プレビューを表示できませんでした",
    "zh-Hant": "無法顯示預覽",
  },
  "Output could not be reserved": {
    ja: "保存する場所を確保できませんでした",
    "zh-Hant": "無法保留輸出位置",
  },
  "The local job coordinator is unavailable.": {
    ja: "変換の管理機能が使えません。",
    "zh-Hant": "無法使用轉檔管理功能。",
  },
  "The source file can never be used as the output target. Choose a different format or collision policy.":
    {
      ja: "元のファイルに上書きすることはできません。別の形式か、同じ名前のときの動きを選び直してください。",
      "zh-Hant": "不能把原檔當成輸出位置。請改選其他格式，或換一種檔名重複時的做法。",
    },
  "The temporary output has no usable parent folder.": {
    ja: "一時ファイルを置けるフォルダーがありません。",
    "zh-Hant": "沒有可以存放暫存檔的資料夾。",
  },
  "Morflo refused an unexpected temporary-file request.": {
    ja: "想定外の一時ファイルのため、処理を止めました。",
    "zh-Hant": "Morflo 拒絕了不明的暫存檔要求。",
  },
  "Converted output is missing": {
    ja: "変換後のファイルが見つかりません",
    "zh-Hant": "找不到轉檔後的成品",
  },
  "The media engine finished without producing a complete temporary file.": {
    ja: "変換エンジンは終わりましたが、完全なファイルができていませんでした。",
    "zh-Hant": "影音引擎結束了，卻沒有做出完整的檔案。",
  },
  "Converted output is incomplete": {
    ja: "変換後のファイルが不完全です",
    "zh-Hant": "轉檔後的成品不完整",
  },
  "Morflo did not publish an empty or invalid temporary file.": {
    ja: "空のファイルや正しくないファイルは保存していません。",
    "zh-Hant": "Morflo 沒有存出空白或無效的檔案。",
  },
  "The source file does not have a usable parent folder.": {
    ja: "元のファイルのフォルダーを使えません。",
    "zh-Hant": "無法使用原檔所在的資料夾。",
  },
  "Choose an output folder.": {
    ja: "保存先のフォルダーを選んでください。",
    "zh-Hant": "請選擇儲存資料夾。",
  },
  "The output folder must be an absolute path.": {
    ja: "保存先は、ドライブから始まる完全なパスで指定してください。",
    "zh-Hant": "儲存資料夾必須是完整路徑。",
  },
  "The output folder is unavailable": {
    ja: "保存先のフォルダーを使えません",
    "zh-Hant": "無法使用儲存資料夾",
  },
  "Choose an existing folder that Morflo can write to.": {
    ja: "保存できる、今あるフォルダーを選んでください。",
    "zh-Hant": "請選擇 Morflo 可以寫入的現有資料夾。",
  },
  "Linked output folders are not accepted": {
    ja: "リンクのフォルダーは保存先にできません",
    "zh-Hant": "不能使用連結資料夾",
  },
  "Choose the destination folder directly.": {
    ja: "リンク先のフォルダーを直接選んでください。",
    "zh-Hant": "請直接選擇目的地資料夾。",
  },
  "The selected output destination is not a folder.": {
    ja: "選んだ保存先はフォルダーではありません。",
    "zh-Hant": "選取的儲存位置不是資料夾。",
  },
  "No safe output name is available": {
    ja: "安全に使える名前がありません",
    "zh-Hant": "沒有可以安全使用的檔名",
  },
  "Move older conversions or choose another output folder.": {
    ja: "前に変換したファイルを移すか、別の保存先を選んでください。",
    "zh-Hant": "請移走先前的成品，或改選其他資料夾。",
  },
  "Temporary output could not be created": {
    ja: "一時ファイルを作れませんでした",
    "zh-Hant": "無法建立暫存檔",
  },
  "Morflo cannot prepare this conversion": {
    ja: "この変換を準備できません",
    "zh-Hant": "無法準備這個轉檔",
  },
  "Conversion preparation could not finish": {
    ja: "変換の準備が終わりませんでした",
    "zh-Hant": "轉檔準備沒有完成",
  },
  "Morflo refused to track an unexpected temporary file.": {
    ja: "想定外の一時ファイルのため、処理を止めました。",
    "zh-Hant": "Morflo 拒絕追蹤不明的暫存檔。",
  },
  "Morflo temporary outputs must use an absolute path.": {
    ja: "一時ファイルの場所は、完全なパスでなければなりません。",
    "zh-Hant": "暫存檔必須使用完整路徑。",
  },
  "Temporary output safety could not be prepared": {
    ja: "一時ファイルを安全に扱う準備ができませんでした",
    "zh-Hant": "無法做好暫存檔的安全準備",
  },
  "The output already exists": {
    ja: "同じ名前のファイルがすでにあります",
    "zh-Hant": "已經有同名的檔案",
  },
  "Choose automatic suffixes, a different folder, or explicitly replace the existing file.": {
    ja: "番号を付ける、別のフォルダーにする、置き換える、のどれかを選んでください。",
    "zh-Hant": "請改成自動加上數字、換資料夾，或選擇取代現有檔案。",
  },
  "The output appeared while converting": {
    ja: "変換中に同じ名前のファイルができました",
    "zh-Hant": "轉檔時出現了同名檔案",
  },
  "Morflo left the newer file untouched. Try again to choose another safe name.": {
    ja: "新しいファイルには触れていません。もう一度試すと、別の名前を使います。",
    "zh-Hant": "Morflo 沒有動那個新檔案。再試一次就會換個檔名。",
  },
  "The output could not be finalized": {
    ja: "ファイルを仕上げられませんでした",
    "zh-Hant": "無法完成成品",
  },
  "The converted temporary file was not published under the final name.": {
    ja: "変換した一時ファイルを、正式な名前で保存できませんでした。",
    "zh-Hant": "轉好的暫存檔沒有存成正式檔名。",
  },
  "Choose MP4 or WebM for this video conversion.": {
    ja: "動画の変換には MP4 か WebM を選んでください。",
    "zh-Hant": "這部影片請選擇 MP4 或 WebM。",
  },
  "This video result is unavailable": {
    ja: "この動画形式には変換できません",
    "zh-Hant": "無法做出這種影片",
  },
  "The detected local media engine does not provide Morflo's validated video encoder path.": {
    ja: "見つかった変換エンジンには、Morflo で確認ずみの動画エンコーダーがありません。",
    "zh-Hant": "找到的影音引擎沒有 Morflo 驗證過的影片編碼器。",
  },
  "Universal MP4 is unavailable": { ja: "MP4 に変換できません", "zh-Hant": "無法輸出通用 MP4" },
  "The detected local media engine does not include the validated H.264 encoder.": {
    ja: "見つかった変換エンジンには、確認ずみの H.264 エンコーダーがありません。",
    "zh-Hant": "找到的影音引擎沒有驗證過的 H.264 編碼器。",
  },
  "Web-friendly WebM is unavailable": {
    ja: "WebM に変換できません",
    "zh-Hant": "無法輸出適合網頁的 WebM",
  },
  "The detected local media engine does not include the validated VP9 encoder.": {
    ja: "見つかった変換エンジンには、確認ずみの VP9 エンコーダーがありません。",
    "zh-Hant": "找到的影音引擎沒有驗證過的 VP9 編碼器。",
  },
  "The source video width is unavailable.": {
    ja: "元の動画の幅が分かりません。",
    "zh-Hant": "無法得知原始影片的寬度。",
  },
  "The source video height is unavailable.": {
    ja: "元の動画の高さが分かりません。",
    "zh-Hant": "無法得知原始影片的高度。",
  },
  "Animated GIF is unavailable": { ja: "GIF に変換できません", "zh-Hant": "無法輸出動態 GIF" },
  "The detected local media engine does not include Morflo's validated palette filters and GIF encoder.":
    {
      ja: "見つかった変換エンジンには、確認ずみのパレットフィルターと GIF エンコーダーがありません。",
      "zh-Hant": "找到的影音引擎沒有驗證過的色盤濾鏡和 GIF 編碼器。",
    },
  "The source duration is unavailable, so a GIF range cannot be set.": {
    ja: "元の動画の長さが分からないため、GIF の範囲を決められません。",
    "zh-Hant": "無法得知影片長度，所以不能設定 GIF 範圍。",
  },
  "Choose a valid GIF range with the end after the start.": {
    ja: "GIF の終了位置は、開始位置より後にしてください。",
    "zh-Hant": "GIF 的結束時間要在開始時間之後。",
  },
  "The GIF range cannot extend beyond the source video.": {
    ja: "GIF の範囲は、元の動画の長さを超えられません。",
    "zh-Hant": "GIF 範圍不能超過原始影片。",
  },
  "Choose an image output format for an image source.": {
    ja: "画像には、画像の形式を選んでください。",
    "zh-Hant": "圖片請選擇圖片格式。",
  },
  "The detected local media engine does not provide the required encoder or container.": {
    ja: "見つかった変換エンジンには、必要なエンコーダーか保存形式がありません。",
    "zh-Hant": "找到的影音引擎缺少需要的編碼器或封裝格式。",
  },
  "Choose how to handle animation": {
    ja: "動く画像の扱い方を選んでください",
    "zh-Hant": "請決定怎麼處理動態圖片",
  },
  "Morflo will not silently select one frame from an animated image.": {
    ja: "Morflo が勝手にコマを選ぶことはありません。",
    "zh-Hant": "Morflo 不會擅自從動態圖片挑一格。",
  },
  "Part of this picture is missing": {
    ja: "この画像は一部が欠けています",
    "zh-Hant": "這張圖片缺了一部分",
  },
  "Morflo will not save a picture that was cut short without being told to.": {
    ja: "途中で切れた画像を、Morflo が断りなく保存することはありません。",
    "zh-Hant": "沒有你的同意，Morflo 不會儲存中途斷掉的圖片。",
  },
  "The file was cut short, so the rest of the picture is gone. Look for a complete copy, or use what is left.":
    {
      ja: "ファイルが途中で切れていて、続きがありません。完全なファイルを探すか、残っている部分を使ってください。",
      "zh-Hant": "檔案在中途斷掉，後面的畫面已經沒有了。請找找完整的檔案，或只用剩下的部分。",
    },
  "This video ends early": {
    ja: "この動画は途中で終わります",
    "zh-Hant": "這部影片會提早結束",
  },
  "The file was cut short, so its end is missing. Morflo converts the part that is there.": {
    ja: "ファイルが途中で切れていて、終わりの部分がありません。Morflo は残っている部分を変換します。",
    "zh-Hant": "檔案在中途斷掉，結尾已經沒有了。Morflo 會轉換剩下的部分。",
  },
  "The file was cut short, and what is left cannot be read. Look for a complete copy.": {
    ja: "ファイルが途中で切れていて、残りの部分も読めません。完全なファイルを探してください。",
    "zh-Hant": "檔案在中途斷掉，剩下的部分也無法讀取。請找找完整的檔案。",
  },
  "WebP output is unavailable": { ja: "WebP に変換できません", "zh-Hant": "無法輸出 WebP" },
  "The detected local media engine does not include a WebP encoder.": {
    ja: "見つかった変換エンジンには WebP エンコーダーがありません。",
    "zh-Hant": "找到的影音引擎沒有 WebP 編碼器。",
  },
  "The detected local media engine does not include Morflo's validated AV1 encoder.": {
    ja: "見つかった変換エンジンには、確認ずみの AV1 エンコーダーがありません。",
    "zh-Hant": "找到的影音引擎沒有驗證過的 AV1 編碼器。",
  },
  "Keeping metadata needs a local media engine": {
    ja: "メタデータを残すには変換エンジンが必要です",
    "zh-Hant": "保留中繼資料需要影音引擎",
  },
  "Morflo's built-in image engine writes no source metadata. Choose Remove metadata, or install a compatible FFmpeg build to keep it.":
    {
      ja: "内蔵の画像エンジンはメタデータを書き込みません。「メタデータを消す」を選ぶか、残すなら対応する FFmpeg を入れてください。",
      "zh-Hant":
        "內建圖片引擎不會寫入中繼資料。請選「移除中繼資料」；想保留的話，請安裝相容的 FFmpeg。",
    },
  "The image preview could not be created": {
    ja: "画像のプレビューを作れませんでした",
    "zh-Hant": "無法建立圖片預覽",
  },
  "Conversion remains available without a thumbnail.": {
    ja: "縮小表示がなくても変換できます。",
    "zh-Hant": "沒有縮圖也能轉檔。",
  },
  "The output preview could not be created": {
    ja: "変換後のプレビューを作れませんでした",
    "zh-Hant": "無法建立成品預覽",
  },
  "The completed file is safe and remains available through Reveal in folder.": {
    ja: "ファイルは無事に保存されています。「フォルダーで表示」から開けます。",
    "zh-Hant": "成品已經存好，可以用「在資料夾中顯示」找到。",
  },
  "The video preview could not be created": {
    ja: "動画のプレビューを作れませんでした",
    "zh-Hant": "無法建立影片預覽",
  },
  "Conversion is still available without a poster frame.": {
    ja: "1 コマの表示がなくても変換できます。",
    "zh-Hant": "沒有單格畫面也能轉檔。",
  },
  "The video moment strip could not be created": {
    ja: "動画の場面を並べられませんでした",
    "zh-Hant": "無法列出影片畫面",
  },
  "Video moments took too long to prepare": {
    ja: "動画の場面の準備に時間がかかりすぎました",
    "zh-Hant": "準備影片畫面花太久時間了",
  },
  "Video preview is unavailable": {
    ja: "動画をプレビューできません",
    "zh-Hant": "無法預覽影片",
  },
  "The source poster and GIF conversion remain available.": {
    ja: "1 コマの表示と GIF への変換は使えます。",
    "zh-Hant": "單格畫面和 GIF 轉檔仍可使用。",
  },
  "Video preview could not be created": {
    ja: "動画のプレビューを作れませんでした",
    "zh-Hant": "無法建立影片預覽",
  },
  "Video preview took too long": {
    ja: "動画のプレビューに時間がかかりすぎました",
    "zh-Hant": "影片預覽花太久時間了",
  },
  "This file is empty": { ja: "このファイルは空です", "zh-Hant": "這個檔案是空的" },
  "Choose a complete image or video file.": {
    ja: "中身のある画像か動画を選んでください。",
    "zh-Hant": "請選擇完整的圖片或影片。",
  },
  "This file could not be inspected": {
    ja: "このファイルを確認できませんでした",
    "zh-Hant": "無法檢查這個檔案",
  },
  "The media engine returned incomplete information for this file.": {
    ja: "変換エンジンから、このファイルの情報を十分に得られませんでした。",
    "zh-Hant": "影音引擎沒有回報完整的檔案資訊。",
  },
  "Symbolic links are not accepted": {
    ja: "シンボリックリンクは使えません",
    "zh-Hant": "不能使用符號連結",
  },
  "Choose the original image or video file directly.": {
    ja: "元の画像か動画を直接選んでください。",
    "zh-Hant": "請直接選擇原本的圖片或影片。",
  },
  "This is not a media file": {
    ja: "画像や動画のファイルではありません",
    "zh-Hant": "這不是圖片或影片檔",
  },
  "Morflo accepts individual image and video files, not folders.": {
    ja: "追加できるのは画像と動画のファイルです。フォルダーは追加できません。",
    "zh-Hant": "Morflo 接受單一的圖片和影片檔，不接受資料夾。",
  },
  "The local media engine could not read the selected file.": {
    ja: "変換エンジンが、選んだファイルを読み込めませんでした。",
    "zh-Hant": "影音引擎無法讀取所選的檔案。",
  },
  "Inspection took too long": {
    ja: "確認に時間がかかりすぎました",
    "zh-Hant": "檢查花太久時間了",
  },
  "The file may be damaged, incomplete, or on an unavailable drive.": {
    ja: "ファイルが壊れているか、途中で切れているか、ドライブにつながっていない可能性があります。",
    "zh-Hant": "檔案可能已損壞、不完整，或所在的磁碟無法使用。",
  },
  "This file needs a local media engine": {
    ja: "このファイルには変換エンジンが必要です",
    "zh-Hant": "這個檔案需要影音引擎",
  },
  "Morflo's built-in engine reads common images. Install a compatible FFmpeg build, or choose an engine folder in Diagnostics, to open videos and other formats.":
    {
      ja: "内蔵エンジンで開けるのは一般的な画像です。動画やほかの形式を開くには、対応する FFmpeg を入れるか、「エンジンの状態」でフォルダーを選んでください。",
      "zh-Hant":
        "內建引擎能讀取常見的圖片。要開啟影片和其他格式，請安裝相容的 FFmpeg，或在「引擎狀態」選擇引擎資料夾。",
    },
  "No image or video was found": {
    ja: "画像も動画も見つかりませんでした",
    "zh-Hant": "找不到圖片或影片",
  },
  "This file does not contain a visual stream Morflo can convert.": {
    ja: "このファイルには、変換できる映像がありません。",
    "zh-Hant": "這個檔案沒有 Morflo 能轉換的畫面。",
  },
  "The media dimensions are not valid": {
    ja: "画像または動画の寸法が正しくありません",
    "zh-Hant": "圖片或影片的尺寸不正確",
  },
  "The file header contains missing or unreasonable dimensions.": {
    ja: "ファイルに書かれた寸法が、抜けているかありえない値です。",
    "zh-Hant": "檔案記錄的尺寸缺漏或不合理。",
  },
  "This image is animated": { ja: "これは動く画像です", "zh-Hant": "這是會動的圖片" },
  "Choose how animation should be handled before creating a still image.": {
    ja: "静止画にする前に、動く画像の扱い方を選んでください。",
    "zh-Hant": "要做成靜態圖片，請先決定怎麼處理動畫。",
  },
  "No audio track": { ja: "音声がありません", "zh-Hant": "沒有聲音" },
  "The converted video will remain silent.": {
    ja: "変換後の動画も無音です。",
    "zh-Hant": "轉檔後的影片一樣沒有聲音。",
  },
  "Multiple audio tracks": { ja: "音声が複数あります", "zh-Hant": "有多條音軌" },
  "Morflo will re-encode every audio track for the selected container.": {
    ja: "すべての音声を、選んだ形式に合わせて変換します。",
    "zh-Hant": "Morflo 會把每條音軌都轉成所選的格式。",
  },
  "Subtitle tracks detected": { ja: "字幕があります", "zh-Hant": "含有字幕" },
  "Morflo will convert compatible subtitle tracks. An incompatible subtitle causes a clear failure instead of being dropped.":
    {
      ja: "対応する字幕は変換します。対応しない字幕があるときは、黙って捨てずに変換を止めて知らせます。",
      "zh-Hant": "Morflo 會轉換相容的字幕。遇到不相容的字幕會明確告知失敗，不會偷偷丟掉。",
    },
  "Chapters detected": { ja: "チャプターがあります", "zh-Hant": "含有章節" },
  "Chapters are kept when Preserve metadata is selected and removed when Remove metadata is selected.":
    {
      ja: "「メタデータを残す」ならチャプターも残り、「メタデータを消す」なら一緒に消えます。",
      "zh-Hant": "選「保留中繼資料」會留下章節，選「移除中繼資料」則會一併移除。",
    },
  "HDR video detected": { ja: "HDR の動画です", "zh-Hant": "這是 HDR 影片" },
  "The first release cannot guarantee HDR preservation across formats.": {
    ja: "形式を変えると、HDR が保たれないことがあります。",
    "zh-Hant": "轉換格式後，不保證能保留 HDR。",
  },
  "Additional video streams detected": { ja: "映像が複数あります", "zh-Hant": "有多條影像" },
  "Morflo converts the primary picture stream only. Additional angles or visual streams are not included.":
    {
      ja: "変換するのは主な映像だけです。別アングルなどの映像は含まれません。",
      "zh-Hant": "Morflo 只轉換主要影像，不包含其他角度或影像。",
    },
  "Container extras detected": {
    ja: "そのほかのデータが含まれています",
    "zh-Hant": "含有其他附加資料",
  },
  "Embedded attachments and private data streams are not copied to the simplified output.": {
    ja: "添付ファイルや独自のデータは、変換後のファイルには入りません。",
    "zh-Hant": "內嵌的附件和私有資料不會放進成品。",
  },
  "This file cannot be opened": {
    ja: "このファイルを開けません",
    "zh-Hant": "無法開啟這個檔案",
  },
  "Check its permissions or choose a local copy.": {
    ja: "アクセス権を確認するか、この端末にあるコピーを選んでください。",
    "zh-Hant": "請檢查權限，或改選存在電腦上的副本。",
  },
  "This file is unavailable": { ja: "このファイルを使えません", "zh-Hant": "無法使用這個檔案" },
  "It may have moved, been disconnected, or become unreadable.": {
    ja: "移動したか、接続が切れたか、読めなくなった可能性があります。",
    "zh-Hant": "檔案可能被移走、磁碟斷線，或變得無法讀取。",
  },
  "This codec is not available": {
    ja: "このコーデックは使えません",
    "zh-Hant": "無法使用這種編碼",
  },
  "The detected local media engine cannot decode this file.": {
    ja: "見つかった変換エンジンでは、このファイルを読み取れません。",
    "zh-Hant": "找到的影音引擎無法解讀這個檔案。",
  },
  "This file appears to be damaged": {
    ja: "ファイルが壊れているようです",
    "zh-Hant": "這個檔案似乎損壞了",
  },
  "The file header or media data ended unexpectedly.": {
    ja: "ファイルのデータが途中で切れています。",
    "zh-Hant": "檔案的資料在中途就斷了。",
  },
  "The detected local media engine could not identify a compatible image or video stream.": {
    ja: "見つかった変換エンジンでは、対応する画像も動画も見つけられませんでした。",
    "zh-Hant": "找到的影音引擎認不出相容的圖片或影片。",
  },
  "The output size limit must be between 1 KB and 100 GB (decimal units).": {
    ja: "ファイルサイズの上限は 1 KB から 100 GB の間にしてください (1 MB = 1,000 KB)。",
    "zh-Hant": "檔案大小上限必須在 1 KB 到 100 GB 之間 (1 MB = 1,000 KB)。",
  },
  "The audio stream count is required for an output size limit.": {
    ja: "音声の数が分からないため、サイズの上限を使えません。",
    "zh-Hant": "無法得知音軌數量，所以不能設定大小上限。",
  },
  "The output could not be measured": {
    ja: "変換後のファイルの大きさを測れませんでした",
    "zh-Hant": "無法測量成品的大小",
  },
  "Morflo did not publish the temporary result. Try the conversion again.": {
    ja: "一時ファイルは保存していません。もう一度変換してください。",
    "zh-Hant": "Morflo 沒有存出暫存檔，請再轉檔一次。",
  },
  "The output could not fit the size limit": {
    ja: "サイズの上限に収まりませんでした",
    "zh-Hant": "壓不到大小上限以內",
  },
  "Increase the limit, choose smaller dimensions or use another format. Morflo kept the source unchanged and did not publish an oversized result.":
    {
      ja: "上限を上げるか、寸法を小さくするか、別の形式を選んでください。元のファイルは変わらず、上限を超えたファイルも保存していません。",
      "zh-Hant":
        "請提高上限、縮小尺寸或改用其他格式。原檔沒有被更動，也沒有存出超過上限的檔案。",
    },
  "This file cannot be inspected again": {
    ja: "このファイルはもう一度確認できません",
    "zh-Hant": "無法重新檢查這個檔案",
  },
  "Remove it from the queue and add the source again.": {
    ja: "リストから外して、もう一度追加してください。",
    "zh-Hant": "請從清單移除，再重新加入原檔。",
  },
  "This queue item is no longer available": {
    ja: "この項目はもう使えません",
    "zh-Hant": "這個項目已經無法使用",
  },
  "Remove the item, add the source file again, and retry.": {
    ja: "リストから外し、元のファイルを追加し直してから試してください。",
    "zh-Hant": "請移除這個項目，重新加入原檔後再試。",
  },
  "The local session state is unavailable": {
    ja: "作業の状態を読み取れません",
    "zh-Hant": "無法取得目前的工作狀態",
  },
  "The preview did not work": { ja: "プレビューできませんでした", "zh-Hant": "預覽沒有成功" },
  "You can still convert this file.": {
    ja: "このファイルはそのまま変換できます。",
    "zh-Hant": "這個檔案還是可以轉檔。",
  },
  "Morflo could not check the local engine": {
    ja: "変換エンジンを確認できませんでした",
    "zh-Hant": "無法檢查引擎",
  },
  "Try again, or choose a folder containing ffmpeg and ffprobe.": {
    ja: "もう一度試すか、ffmpeg と ffprobe が入っているフォルダーを選んでください。",
    "zh-Hant": "請再試一次，或選擇放有 ffmpeg 和 ffprobe 的資料夾。",
  },
  "Morflo could not start the local media engine.": {
    ja: "変換エンジンを起動できませんでした。",
    "zh-Hant": "Morflo 無法啟動影音引擎。",
  },
  "Preview unavailable": { ja: "プレビューを表示できません", "zh-Hant": "無法預覽" },
  "You can still convert this range.": {
    ja: "この範囲はそのまま変換できます。",
    "zh-Hant": "這個範圍還是可以轉檔。",
  },
  "Inspection could not restart": {
    ja: "もう一度確認できませんでした",
    "zh-Hant": "無法重新檢查",
  },
  "Remove the file and add it again.": {
    ja: "リストから外して、もう一度追加してください。",
    "zh-Hant": "請移除檔案後重新加入。",
  },
  "PNG encoder": { ja: "PNG エンコーダー", "zh-Hant": "PNG 編碼器" },
  "JPEG encoder": { ja: "JPEG エンコーダー", "zh-Hant": "JPEG 編碼器" },
  "AVIF muxer and the validated libaom AV1 encoder": {
    ja: "AVIF の書き出しと、確認ずみの libaom AV1 エンコーダー",
    "zh-Hant": "AVIF 封裝和驗證過的 libaom AV1 編碼器",
  },
  "ICO muxer, PNG encoder, and scale filter": {
    ja: "ICO の書き出し、PNG エンコーダー、サイズ変更フィルター",
    "zh-Hant": "ICO 封裝、PNG 編碼器和縮放濾鏡",
  },
  "A preview is unavailable for this completed output.": {
    ja: "この変換後のファイルはプレビューできません。",
    "zh-Hant": "這個成品無法預覽。",
  },
  "A preview is measured and removed. It cannot be saved as an output.": {
    ja: "プレビューは測ったあとに消すため、保存できません。",
    "zh-Hant": "預覽測量後就會清除，不能存成成品。",
  },
  "GIF width must be between 160 and 1,280 pixels.": {
    ja: "GIF の幅は 160 から 1,280 px の間にしてください。",
    "zh-Hant": "GIF 寬度必須在 160 到 1,280 px 之間。",
  },
  "GIF frame rate must be between 5 and 30 frames per second.": {
    ja: "GIF のフレーム数は、1 秒あたり 5 から 30 の間にしてください。",
    "zh-Hant": "GIF 影格率必須在每秒 5 到 30 格之間。",
  },
  "AVIF output is unavailable": { ja: "AVIF に変換できません", "zh-Hant": "無法輸出 AVIF" },
  "A moment strip requires a video with a known duration.": {
    ja: "場面を並べるには、長さの分かる動画が必要です。",
    "zh-Hant": "要列出畫面，必須先知道影片長度。",
  },
  "GIF conversion remains available without the moment strip.": {
    ja: "場面の一覧がなくても GIF に変換できます。",
    "zh-Hant": "沒有畫面列也能轉成 GIF。",
  },
  "GIF size limits are not supported. Turn off the limit and adjust the GIF width, frame rate or range instead.":
    {
      ja: "GIF ではサイズの上限を使えません。上限を外して、幅、フレーム数、範囲で調整してください。",
      "zh-Hant": "GIF 不能設定大小上限。請關閉上限，改調整寬度、影格率或範圍。",
    },
  "A finite video duration is required for an output size limit.": {
    ja: "動画の長さが分からないため、サイズの上限を使えません。",
    "zh-Hant": "無法得知影片長度，所以不能設定大小上限。",
  },
  "A local inspection task ended unexpectedly.": {
    ja: "ファイルの確認が予期せず終わりました。",
    "zh-Hant": "檔案檢查意外中止了。",
  },
};
