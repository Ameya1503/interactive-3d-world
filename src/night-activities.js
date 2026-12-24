const flavours = [
  {name:'Sakura',color:'#e7acbf'},
  {name:'Vanilla',color:'#f1dfbc'},
  {name:'Matcha',color:'#a4b57f'},
];

export function createNightActivities({content,open,close,releaseWish,discover}) {
  let timers=[], generation=0;
  const later=(fn,delay)=>{const id=setTimeout(fn,delay);timers.push(id);return id;};
  function cleanup(){++generation;timers.forEach(clearTimeout);timers=[];}
  function button(text,fn,className='activity-button') {
    const element=document.createElement('button');
    element.type='button';element.className=className;element.textContent=text;
    element.addEventListener('click',fn);return element;
  }
  function start(title,kicker){cleanup();open(title,kicker);content.replaceChildren();}
  function text(value,className='activity-intro'){
    const p=document.createElement('p');p.className=className;p.textContent=value;content.append(p);return p;
  }
  function dango(){
    start('A skewer of little joys.','THE NIGHT MARKET');
    text('Match the three flavours from left to right. No timer, just something sweet.');
    let selected=[], served=0, target=[];
    const order=document.createElement('div');order.className='dango-order';content.append(order);
    const skewer=document.createElement('div');skewer.className='dango-skewer';skewer.setAttribute('aria-label','Your dango skewer');content.append(skewer);
    const status=text('','activity-feedback');status.setAttribute('aria-live','polite');
    const choices=document.createElement('div');choices.className='activity-choices';content.append(choices);
    const draw=()=>{
      skewer.replaceChildren();
      selected.forEach(index=>{const ball=document.createElement('span');ball.className='dango-ball';ball.style.background=flavours[index].color;ball.textContent=flavours[index].name;skewer.append(ball);});
    };
    const newOrder=()=>{
      selected=[];draw();target=Array.from({length:3},()=>Math.floor(Math.random()*flavours.length));
      content.querySelectorAll('button').forEach(control=>control.disabled=false);
      order.replaceChildren();
      target.forEach((index,i)=>{const tag=document.createElement('span');tag.textContent=(i+1)+'. '+flavours[index].name;tag.style.borderColor=flavours[index].color;order.append(tag);});
      status.textContent=served?'Lovely! '+served+' skewer'+(served===1?'':'s')+' served. Try another?':'Your first order is waiting.';
    };
    flavours.forEach((flavour,index)=>choices.append(button(flavour.name,()=>{
      if(selected.length===3)return;
      selected.push(index);draw();
      if(selected.length===3){
        if(selected.every((value,i)=>value===target[i])){served++;discover('dango');status.textContent='Perfect! A little sweetness, made by you.';content.querySelectorAll('button').forEach(control=>control.disabled=true);later(newOrder,1800);}
        else status.textContent='A different combination! Undo a piece or clear the skewer to try again.';
      }
    })));
    const actions=document.createElement('div');actions.className='activity-choices';
    actions.append(button('Undo',()=>{selected.pop();draw();status.textContent='Choose the next flavour.';}),button('Clear skewer',()=>{selected=[];draw();status.textContent='A fresh start.';}));
    content.append(actions);newOrder();
  }
  function tea(){
    start('One quiet cup.','THE TEA GARDEN');
    text('Choose a tea, then let it steep. Take one slow breath while the steam rises.');
    const cup=document.createElement('div');cup.className='tea-cup';cup.setAttribute('aria-hidden','true');
    cup.innerHTML='<span class="tea-steam">∿ ∿ ∿</span><span class="tea-liquid"></span>';
    content.append(cup);
    const status=text('What would feel good tonight?','activity-feedback');status.setAttribute('aria-live','polite');
    const choices=document.createElement('div');choices.className='activity-choices';content.append(choices);
    for(const [name,color] of [['Matcha','#95aa70'],['Sakura tea','#dfa5b3'],['Roasted rice tea','#ba9469']]){
      choices.append(button(name,()=>{
        choices.querySelectorAll('button').forEach(b=>b.disabled=true);
        cup.style.setProperty('--tea-color',color);cup.classList.add('is-brewing');
        status.textContent='Breathe in… let your shoulders settle.';
        const run=generation;
        later(()=>{if(run===generation)status.textContent='Breathe out… there is nowhere else you need to be.';},2600);
        later(()=>{
          if(run!==generation)return;
          cup.classList.add('is-ready');status.textContent='Your '+name.toLowerCase()+' is ready.';
          const sip=button('Take a little sip',()=>{
            discover('tea');cup.classList.remove('is-brewing');cup.classList.add('is-sipped');
            status.textContent='Warm hands. A softer moment. You can stay a little longer.';
            choices.replaceChildren(button('Make another cup',tea));
          });
          choices.replaceChildren(sip);
        },5800);
      }));
    }
  }
  function wish(){
    start('Let a little wish go.','THE WISHING PAVILION');
    text('Something for tomorrow. Something for us. Or simply a gentler day.');
    const form=document.createElement('form');form.className='wish-form';
    const label=document.createElement('label');label.htmlFor='night-wish';label.textContent='Your wish';
    const input=document.createElement('textarea');input.id='night-wish';input.maxLength=180;input.rows=3;input.placeholder='Tonight, I wish…';input.required=true;
    const note=document.createElement('small');note.textContent='Just for this moment — your words are not saved or sent.';
    const submit=document.createElement('button');submit.type='submit';submit.className='activity-button';submit.textContent='Release my lantern';
    form.append(label,input,note,submit);content.append(form);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!input.value.trim()){input.setCustomValidity('Add a little wish first.');input.reportValidity();return;}
      discover('wish');releaseWish();input.value='';close();
      const notice=document.createElement('div');notice.className='activity-toast';notice.setAttribute('role','status');notice.textContent='Your lantern is rising above the pavilion.';
      document.body.append(notice);setTimeout(()=>notice.remove(),4500);
    });
    input.addEventListener('input',()=>input.setCustomValidity(''));
  }
  return {
    cleanup,
    open(key){const activities={dango,tea,wish};if(!activities[key])return false;activities[key]();content.querySelector('button,textarea')?.focus();return true;},
  };
}
