const player=document.querySelector('[data-guide-video]');
if(player)for(const link of document.querySelectorAll('.app-options [data-start]')){
 link.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||player.error)return;
  event.preventDefault();
  player.currentTime=Number(link.dataset.start);
  player.scrollIntoView({block:'center'});
  player.play().catch(()=>player.focus());
 });
}
