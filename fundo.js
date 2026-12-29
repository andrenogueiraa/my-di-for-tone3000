// O ícone da extensão e o ⚙ da pílula abrem a página dos DIs.
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.abrir === 'dis') chrome.runtime.openOptionsPage();
});
