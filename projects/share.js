const button = document.getElementById('share');
button.hidden = false;
button.onclick = async () => {
  const url = location.href.split('#')[0];
  try {
    if (navigator.share) return await navigator.share({title:document.title,url});
    await navigator.clipboard.writeText(url);
    button.textContent = 'Link copied';
    setTimeout(() => button.textContent = 'Share project', 2000);
  } catch (error) {
    if (error.name !== 'AbortError') window.prompt('Copy project link',url);
  }
};
