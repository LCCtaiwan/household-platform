// 提供網頁入口，並載入允許使用的 HTML 檔案。

function doGet(e) {
  var page = e && e.parameter && e.parameter.page;
  var template = HtmlService.createTemplateFromFile('Index');
  // 只有固定頁名能進樣板，絕不插入原始網址參數。
  template.initialPage = ['home', 'inventory', 'intake', 'shopping', 'tasks', 'assets', 'admin']
    .indexOf(page) >= 0 ? page : '';
  return template
    .evaluate()
    .setTitle('智慧家庭管理平台')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  if (INCLUDE_NAMES.indexOf(name) < 0) {
    throw new AppError_('FORBIDDEN', '無法載入這個頁面');
  }

  return HtmlService.createHtmlOutputFromFile(name).getContent();
}
