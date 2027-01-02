/* Keep the public entry page usable if the 3D module cannot initialise. */
export async function startOrbit(load = () => import('./main.js'), doc = document) {
  const intro = doc.getElementById('intro');
  const fallback = doc.getElementById('startupFallback');
  const message = doc.getElementById('startupFallbackMessage');
  const buttons = ['startMouse', 'startCam'].map(id => doc.getElementById(id));
  try {
    await load();
    buttons.forEach(button => { button.disabled = false; });
    return true;
  } catch (error) {
    const reason = String(error?.message ?? error);
    console.error('[ORBIT] 3D startup failed:', error);
    const webgl = /webgl|graphics context/i.test(reason);
    message.textContent = webgl
      ? '当前浏览器无法创建 WebGL 三维渲染环境。你可以先浏览轻量版行星知识卡，或在支持 WebGL 的浏览器中重试。'
      : '三维资源暂时无法加载。你可以先浏览轻量版行星知识卡，稍后再重试。';
    intro.classList.remove('gone');
    intro.style.removeProperty('display');
    intro.classList.add('render-failed');
    fallback.hidden = false;
    return false;
  }
}

if (typeof document !== 'undefined') startOrbit();
