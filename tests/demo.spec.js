import {expect,test} from '@playwright/test';

const preview=process.env.SPORE_CAPTURE_DIR;
async function capture(page,file){if(preview)await page.screenshot({path:preview+'/'+file,animations:'disabled'});}

test('launches, enables 3D controls, selects a landmark and edits the virtual network',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('./');
  await expect(page.getByRole('heading',{name:'See how campus air could change.'})).toBeVisible();
  await expect(page.locator('.brand-mark')).toBeVisible();
  await expect.poll(()=>page.locator('.brand-mark').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await page.locator('#landing-map canvas').waitFor();
  await capture(page,'SPORE-landing.png');
  await page.getByRole('link',{name:'Launch demo'}).click();
  await expect(page.getByRole('heading',{name:'Campus overview'})).toBeVisible();
  await expect(page.locator('#map-mode')).toHaveText('3D CAMPUS');
  await expect(page.locator('#network-count')).toHaveText('8 active');
  if(!process.env.SPORE_TEST_URL)await expect(page.locator('.model-pill')).toHaveText('Online backend');
  await capture(page,'SPORE-campus.png');
  await page.getByRole('button',{name:'Switch between top and isometric view'}).click();
  await page.getByText('Layers',{exact:true}).click();
  await page.getByLabel('Building labels').check();
  await page.getByLabel('Heatmap',{exact:true}).uncheck();
  await expect(page.locator('#heat-legend')).toBeHidden();
  await page.getByText('Layers',{exact:true}).click();
  await page.locator('.map-label').filter({hasText:'Science Labs'}).click();
  await expect(page.getByRole('heading',{name:'Science Labs'})).toBeVisible();
  await page.getByRole('button',{name:'Back to sensors'}).click();
  await page.getByRole('button',{name:'Reset camera'}).click();
  await page.locator('.map-top-actions').getByRole('button',{name:'Add sensor'}).click();
  await page.getByRole('button',{name:'Enter coordinates'}).click();
  await page.getByLabel('Latitude').fill('45.56565');
  await page.getByLabel('Longitude').fill('12.4302');
  await page.getByRole('button',{name:'Set location'}).click();
  await page.getByLabel('Name',{exact:true}).fill('Test courtyard');
  await page.getByRole('dialog').getByLabel('Environment').selectOption('green');
  await page.getByRole('button',{name:'Save sensor'}).click();
  await expect(page.getByRole('heading',{name:'Test courtyard'})).toBeVisible();
  await expect(page.locator('#network-count')).toHaveText('9 active');
  await page.getByRole('button',{name:'Move',exact:true}).click();
  await expect(page.getByText('Select a location for this sensor')).toBeVisible();
  await page.locator('#map-canvas canvas').click({position:{x:420,y:240}});
  await expect(page.getByText('Sensor moved and its local profile updated')).toBeVisible();
  await page.reload();
  await expect(page.locator('#network-count')).toHaveText('9 active');
  await page.locator('#active-sensor').selectOption({label:'Test courtyard'});
  await page.getByRole('button',{name:'Configure',exact:true}).click();
  await page.getByLabel('Sensor online').uncheck();
  await page.getByRole('button',{name:'Save sensor'}).click();
  await expect(page.locator('#network-count')).toHaveText('8 active');
  await page.getByRole('button',{name:'Configure',exact:true}).click();
  await page.getByRole('button',{name:'Remove sensor',exact:true}).click();
  await page.getByRole('button',{name:'Remove sensor',exact:true}).click();
  await expect(page.locator('#active-sensor')).not.toContainText('Test courtyard');
  expect(errors).toEqual([]);
});

test('scenarios, timeline playback, forecast comparisons and CSV exports work',async({page})=>{
  await page.goto('./#scenarios');
  await page.getByLabel('Preset').selectOption('Heavy Traffic');
  await expect(page.locator('#out-traffic')).toHaveText('2.5×');
  await expect(page.locator('#scenario-baseline')).toContainText('+');
  await page.getByRole('button',{name:'Play timeline'}).click();
  await expect(page.getByRole('button',{name:'Pause timeline'})).toBeVisible();
  await expect(page.locator('#time-stamp')).toContainText('Model forecast',{timeout:6000});
  await page.getByRole('button',{name:'Pause timeline'}).click();
  await page.getByRole('button',{name:'Jump to date and time'}).click();
  await expect(page.getByLabel('Simulation time (UTC)')).toBeVisible();
  await page.getByRole('button',{name:'Set time'}).click();
  await page.getByRole('button',{name:'Reset scenario'}).click();
  await expect(page.getByLabel('Preset')).toHaveValue('Normal School Day');
  await capture(page,'SPORE-scenarios.png');
  await page.getByRole('link',{name:'Forecast',exact:true}).click();
  await page.getByLabel('Compare with').selectOption('SPORE-02');
  await page.getByLabel('Horizon').selectOption('72');
  await expect(page.locator('#forecast-intro')).toContainText('72h');
  await expect(page.locator('.chart-compare')).toHaveCount(1);
  await capture(page,'SPORE-forecast.png');
  const csv=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export CSV'}).click();
  expect((await csv).suggestedFilename()).toBe('spore-model-forecast.csv');
  await page.getByRole('link',{name:'AI Lab',exact:true}).click();
  await expect(page.getByText('84,480')).toBeVisible();
  await expect(page.getByRole('rowheader',{name:'Persistence'})).toBeVisible();
  await page.getByLabel('Parameter').selectOption('temp');
  const training=page.waitForEvent('download');
  await page.getByRole('button',{name:'Training CSV'}).click();
  expect((await training).suggestedFilename()).toBe('spore-synthetic-training.csv');
});

test('the production service worker keeps maps, scenarios and forecasts available offline',async({context,page})=>{
  await page.goto('./?map2d#overview');
  await expect(page.locator('#map-mode')).toHaveText('2D CAMPUS');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const manifest=await page.evaluate(async()=>{
    const source=document.querySelector('link[rel=manifest]').href;
    return fetch(source).then(response=>response.json());
  });
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some(item=>item.purpose==='maskable')).toBeTruthy();
  const cdp=await context.newCDPSession(page);
  const result=await cdp.send('Page.getInstallabilityErrors');
  expect(result.installabilityErrors).toEqual([]);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Campus overview'})).toBeVisible();
  await expect(page.locator('.model-pill')).toHaveText('Offline browser model');
  await page.getByRole('link',{name:'Scenarios',exact:true}).click();
  await page.getByLabel('Preset').selectOption('Rainy Day');
  await expect(page.locator('#out-rain')).toHaveText('5 mm/h');
  await page.getByRole('link',{name:'Forecast',exact:true}).click();
  await expect(page.locator('.chart-forecast')).toBeVisible();
});

for(const [name,width,height] of [['tablet',768,1024],['mobile',390,844]]){
  test(`${name} layout fits and dark theme applies`,async({page})=>{
    await page.setViewportSize({width,height});
    await page.goto('./#overview');
    await expect(page.getByRole('heading',{name:'Campus overview'})).toBeVisible();
    await page.getByRole('button',{name:'Switch to dark mode'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await capture(page,`SPORE-${name}-dark.png`);
  });
}

test('resizing keeps navigation, campus controls and forecast labels usable',async({page})=>{
  await page.goto('./#overview');
  await page.locator('#active-sensor').selectOption({label:'Sports Area'});
  const viewports=[
    {width:1440,height:900},
    {width:768,height:1024},
    {width:520,height:820},
    {width:320,height:680},
    {width:844,height:390},
    {width:1280,height:720},
  ];
  for(const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect.poll(()=>page.evaluate(()=>{
      const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
      const intersects=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      const nav=bounds('.tabs');
      const logo=bounds('.brand');
      const actions=bounds('.top-actions');
      const heading=bounds('.map-heading h2');
      const controls=bounds('.map-top-actions');
      const stage=bounds('.map-stage');
      const canvas=document.querySelector('#map-canvas canvas');
      const barsFit=[...document.querySelectorAll('.tabs a')].every(link=>{
        const tab=link.getBoundingClientRect();
        return tab.left>=nav.left-1&&tab.right<=nav.right+1&&!intersects(tab,logo)&&!intersects(tab,actions)
          &&link.scrollWidth<=link.clientWidth+1;
      });
      return {
        navigation:barsFit,
        mapHeader:!intersects(heading,controls),
        canvas:Math.abs(canvas.width-stage.width)<=2&&Math.abs(canvas.height-stage.height)<=2,
        page:document.documentElement.scrollWidth<=window.innerWidth+1,
      };
    })).toEqual({navigation:true,mapHeader:true,canvas:true,page:true});
    await expect(page.locator('#active-sensor')).toHaveValue('SPORE-04');
  }

  await page.getByRole('link',{name:'Forecast',exact:true}).click();
  await page.getByLabel('Horizon').selectOption('1');
  for(const {width,height} of [viewports[0],viewports[3],viewports[4]]) {
    await page.setViewportSize({width,height});
    // Resizing redraws the SVG on requestAnimationFrame. Read the current
    // DOM in one evaluation instead of holding a locator's stale SVG handle.
    await expect.poll(()=>page.evaluate(()=>{
      const svg=document.querySelector('#forecast-chart svg');
      if(!svg||!svg.isConnected||!svg.parentElement) return {fits:false,readable:false};
      const labels=[...svg.querySelectorAll('.chart-tick')].filter(label=>label.parentNode===svg&&+label.getAttribute('y')>svg.viewBox.baseVal.height-20);
      return {
        fits:Math.abs(svg.viewBox.baseVal.width-svg.parentElement.clientWidth)<=1,
        readable:labels.length>=2&&labels.every((label,index)=>!index||label.getBoundingClientRect().left>=labels[index-1].getBoundingClientRect().right),
      };
    })).toEqual({fits:true,readable:true});
  }
});
