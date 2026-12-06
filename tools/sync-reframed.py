"""Sync public Reframed artwork pages/taxonomies; no private API or image bulk download.
Resume cache, four requests/second, four workers, bounded replies, 429 backoff.
Explanations are original viewing notes; existing original study notes are preserved.
"""
import concurrent.futures, hashlib, html, json, re, threading, time, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.build/reframed-cache';CACHE.mkdir(parents=True,exist_ok=True)
ORIGIN='https://www.reframed.gallery'
lock=threading.Lock();next_request=0.
def get(url):
 global next_request
 key=hashlib.sha256(url.encode()).hexdigest();path=CACHE/(key+'.html')
 if path.exists():return path.read_text()
 for attempt in range(4):
  with lock:
   wait=max(0,next_request-time.monotonic());next_request=max(next_request,time.monotonic())+.25
  time.sleep(wait)
  try:
   request=urllib.request.Request(url,headers={'User-Agent':'LumaPersonalArtBrowser/1.0'})
   with urllib.request.urlopen(request,timeout=25) as response:
    data=response.read(2*1024*1024+1)
   if len(data)>2*1024*1024:raise ValueError('Page too large')
   text=data.decode('utf8');path.write_text(text);return text
  except Exception:
   if attempt==3:raise
   time.sleep(2**attempt)
def rsc_objects(text):
 def walk(v):
  if isinstance(v,dict):
   if all(k in v for k in ['r2Key','alt','href']):yield v
   for child in v.values():yield from walk(child)
  elif isinstance(v,list):
   for child in v:yield from walk(child)
 for match in re.finditer(r'self\.__next_f\.push\((\[.*?\])\)</script>',text):
  try:payload=json.loads(match[1])[1]
  except (ValueError,IndexError):continue
  for line in payload.splitlines():
   try:value=json.JSONDecoder().raw_decode(line.split(':',1)[1])[0]
   except (ValueError,IndexError):continue
   yield from walk(value)
def main():
 manifest=ROOT/'extras/art/catalog.json';seed=json.loads(manifest.read_text());old=[item for item in seed if item['collection']!='reframed'];by_source={item['source']:item for item in seed if item['collection']=='reframed'}
 sitemap=get(ORIGIN+'/sitemap.xml');urls=[node.text for node in ET.fromstring(sitemap).iter() if node.tag.endswith('loc')]
 artworks=[url for url in urls if len(urllib.parse.urlsplit(url).path.strip('/').split('/'))==2 and not any('/'+key+'/' in url for key in ['collections','colors','tags'])]

 # Recent listings can lead the sitemap after new works are published.
 recent=get(ORIGIN+'/recent')
 recent_pages=sorted(set([ORIGIN+'/recent']+[ORIGIN+html.unescape(link) for link in re.findall(r'href="([^"]+)"',recent) if re.fullmatch(r'/recent/page/\d+',html.unescape(link))]))
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as recent_pool:
  for text in recent_pool.map(get,recent_pages):
   for tile in rsc_objects(text):
    href=tile['href']
    if href.startswith('/') and len(href.strip('/').split('/'))==2:
     url=ORIGIN+href
     if url not in artworks:artworks.append(url)
 print('Public catalog URLs:',len(artworks),flush=True)
 categories=[url for url in urls if '/collections/' in url]
 colors=['red','orange','gold','yellow','green','teal','blue','navy','purple','pink','earth','black','white','neutral']
 categories += [ORIGIN+'/colors/'+color for color in colors]
 memberships={};taxonomy={'collections':{},'colors':{}}
 # Scan every category page (including pagination) to preserve real membership.
 queue=list(categories);seen=set()
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  while queue:
   batch=[url for url in queue if url not in seen];queue=[]
   for url in batch:seen.add(url)
   for url,text in zip(batch,pool.map(get,batch)):
    path=urllib.parse.urlsplit(url).path;parts=path.strip('/').split('/');kind=parts[0];slug=parts[1]
    name=re.search(r'<h1[^>]*>(.*?)</h1>',text,re.S)
    name=html.unescape(re.sub('<[^>]+>','',name[1])).strip() if name else slug.replace('-',' ').title()
    if kind=='colors':name=slug.title()
    taxonomy[kind].setdefault(slug,name)
    name=taxonomy[kind][slug]
    for tile in rsc_objects(text):memberships.setdefault(tile['href'],{}).setdefault(kind,set()).add(name)
    for link in re.findall(r'href="([^"]+)"',text):
     link=html.unescape(link)
     if re.fullmatch(re.escape('/'+kind+'/'+slug)+r'/page/\d+',link) and ORIGIN+link not in seen:queue.append(ORIGIN+link)
   print('Taxonomy pages:',len(seen),'pending:',len(set(queue)),flush=True)
  def parse(url):
   text=get(url);schema=None
   for raw in re.findall(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>',text,re.S):
    value=json.loads(raw)
    if isinstance(value,dict) and value.get('@type')=='VisualArtwork':schema=value;break
   if not schema:raise ValueError('No artwork metadata: '+url)
   path=urllib.parse.urlsplit(url).path;prior=by_source.get(url,{})
   content=schema.get('contentUrl') or schema.get('image');assert isinstance(content,str) and content.startswith('https://cdn.reframed.gallery/')
   key=content.split('https://cdn.reframed.gallery/',1)[1]
   image='https://cdn.reframed.gallery/cdn-cgi/image/width=1920,quality=85,format=jpeg/'+key
   thumb='https://cdn.reframed.gallery/cdn-cgi/image/width=400,quality=75,format=jpeg/'+key
   groups=memberships.get(path,{})
   # Original viewing prompts, rather than copying Reframed's authored essays.
   group_names=sorted(groups.get('collections',[]))
   prompts=[
    (['abstract','expressionism','geometric','gestural'], 'Follow the balance of shapes, edges and empty space. Consider how the marks and colour relationships suggest movement without needing a literal subject.'),
    (['impression','pointill','water lilies'], 'Compare neighbouring touches of colour and the treatment of light. Step back mentally from the individual marks to see how they combine into the larger scene.'),
    (['winter','snow','mist','fog'], 'Look closely at the colours within the pale areas and shadows. Notice how softened edges and changes in contrast create weather, distance and atmosphere.'),
    (['portrait','unveiled','dutch golden'], 'Consider the direction of the gaze, the pose and the surrounding space. Notice how the strongest areas of light guide attention toward the figure.'),
    (['sea','coast','water','harbour','harbor','river'], 'Trace the relationship between the horizon, reflections and the nearer forms. Look for repeated shapes and colours that connect the water with the surrounding space.'),
    (['photograph','witness','war','street'], 'Consider what the framing includes and leaves outside the image. Look for the way light, scale and the arrangement of forms guide the reading of the scene.'),
    (['flower','blossom','still life'], 'Compare the shapes and rhythms of the individual forms. Notice how light, colour and the surrounding empty space turn familiar objects into a composition.'),
    (['landscape','mountain','countryside','romantic','grand tour','open road'], 'Follow the route your eye takes from the foreground into the distance. Consider how scale, weather and the placement of light shape the mood of the landscape.')
   ]
   context=' '.join(group_names).lower()
   prompt=next((text for keys,text in prompts if any(key in context for key in keys)), 'Compare the strongest contrasts with the quieter parts of the image. Notice how colour, line and the distribution of visual weight guide your attention through the composition.')
   existing=prior.get('note','')
   note=existing if existing and not existing.startswith('Reframed: “') else prompt
   item=dict(id=prior.get('id','reframed-'+hashlib.sha1(path.encode()).hexdigest()[:16]),collection='reframed',title=schema['name'],artist=schema.get('artist',{}).get('name','Unknown artist'),date=schema.get('dateCreated',''),image=image,thumbnail=thumb,imageSource=image,source=url,note=note,remote=True,collections=sorted(groups.get('collections',[])),colors=sorted(groups.get('colors',[])))
   item['tags']=item['collections'][:]
   width=schema.get('width',{}).get('name','');height=schema.get('height',{}).get('name','')
   try:item['tags'].append('Portrait format' if int(re.sub(r'\D','',width))<int(re.sub(r'\D','',height)) else 'Landscape format')
   except (ValueError,TypeError):pass
   if prior.get('sha256') and (prior.get('offlineImage') or prior.get('image','').startswith('art/')):
    item['offlineImage']=prior.get('offlineImage',prior['image']);item['sha256']=prior['sha256']
   return item
  result=[]
  for index,item in enumerate(pool.map(parse,artworks)):
   result.append(item)
   if (index+1)%50==0:print('Artwork metadata:',index+1,'/',len(artworks),flush=True)
 # Stable catalog order, separate original collection metadata.
 manifest.write_text(json.dumps(old+result,ensure_ascii=False,indent=2)+'\n')
 taxonomy.update({'artworks':len(result),'artists':len(set(item['artist'] for item in result)),'synced_at':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'source':ORIGIN})
 (ROOT/'extras/art/taxonomy.json').write_text(json.dumps(taxonomy,ensure_ascii=False,indent=2)+'\n')
 print('Complete:',len(result),'Reframed works,',taxonomy['artists'],'artists,',len(taxonomy['collections']),'collections',flush=True)
if __name__=='__main__':main()
