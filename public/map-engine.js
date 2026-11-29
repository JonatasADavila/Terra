/* One native MapLibre renderer. The small facade preserves Terra's map operations. */
(function(root){
'use strict';let sequence=0;
const lngLat=p=>Array.isArray(p)?[p[1],p[0]]:[p.lng,p.lat],feature=(id,geometry,properties)=>({type:'Feature',id,geometry,properties});
function text(html){const node=document.createElement('div');node.innerHTML=html;return node.textContent;}
class MapView{
 constructor(id,options){this.native=new root.maplibregl.Map({container:id,style:'/terra-map.json?v=5',minZoom:options.minZoom||2,maxZoom:options.maxZoom||19,center:[-46.661,-23.575],zoom:13,attributionControl:true,renderWorldCopies:true,fadeDuration:0,dragRotate:false,pitchWithRotate:false});this.native.touchZoomRotate.disableRotation();this.shapes=new Set();this.groups=new Set();this.frame=null;this.attributionControl={addAttribution(){}};this.native.on('style.load',()=>this.install());}
 install(){if(this.native.getSource('terra-overlays'))return;this.native.addSource('terra-overlays',{type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:18});
 this.native.addLayer({id:'terra-areas',type:'fill',source:'terra-overlays',filter:['==',['get','kind'],'area'],paint:{'fill-color':['get','fill'],'fill-opacity':['get','fillOpacity']}});
 this.native.addLayer({id:'terra-area-edges',type:'line',source:'terra-overlays',filter:['==',['get','kind'],'area'],paint:{'line-color':['get','color'],'line-width':['get','weight'],'line-opacity':['get','opacity']}});
 this.native.addLayer({id:'terra-lines',type:'line',source:'terra-overlays',filter:['==',['get','kind'],'line'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['get','weight'],'line-opacity':['get','opacity']}});
 this.native.addLayer({id:'terra-dots',type:'circle',source:'terra-overlays',filter:['==',['get','kind'],'dot'],paint:{'circle-color':['get','fill'],'circle-radius':['get','radius'],'circle-opacity':['get','fillOpacity'],'circle-stroke-color':['get','color'],'circle-stroke-width':['get','weight']}});
 this.flush();if(!this.eventsInstalled){this.eventsInstalled=true;this.native.on('click',e=>{const layers=['terra-lines','terra-dots','terra-areas'].filter(id=>this.native.getLayer(id));const hits=this.native.queryRenderedFeatures(e.point,{layers});const object=[...this.shapes].find(s=>s.id===hits[0]?.id);if(object?.click)object.click(e);if(object?.tooltip)new root.maplibregl.Popup().setLngLat(e.lngLat).setText(text(object.tooltip)).addTo(this.native);});}}
 queue(){if(this.frame!==null)return;this.frame=root.requestAnimationFrame(()=>{this.frame=null;this.flush();});}
 flush(){const source=this.native.getSource('terra-overlays');if(source)source.setData({type:'FeatureCollection',features:[...this.shapes].map(s=>s.toFeature()).filter(Boolean)});}
 addLayer(layer){layer._attach(this);return this;}removeLayer(layer){layer._detach();return this;}
 setView(p,zoom){this.native.jumpTo({center:lngLat(p),zoom:zoom??this.getZoom()});return this;}setZoom(z){this.native.setZoom(z);return this;}zoomIn(){this.native.zoomIn();return this;}zoomOut(){this.native.zoomOut();return this;}getZoom(){return this.native.getZoom();}
 on(event,fn){this.native.on(event,e=>fn(event==='click'?{...e,latlng:{lat:e.lngLat.lat,lng:e.lngLat.lng}}:e));return this;}
 getBounds(){return this.native.getBounds();}getContainer(){return this.native.getContainer();}getSize(){const c=this.native.getContainer();return{x:c.clientWidth,y:c.clientHeight};}
 invalidateSize(){this.native.resize();return this;}
 project(p,z){if(z!==undefined&&z!==this.getZoom())throw Error('Projeção exige o zoom atual.');return this.native.project(lngLat(p));}unproject(p){return this.native.unproject(p);}
 panTo(p,opts={}){const c=lngLat(p),delta=this.native.project(c),mid=this.native.project(this.native.getCenter());if(Math.hypot(delta.x-mid.x,delta.y-mid.y)<2)return this;opts.animate===false?this.native.jumpTo({center:c}):this.native.easeTo({center:c,duration:250});return this;}
 fitBounds(points,opts={}){const b=new root.maplibregl.LngLatBounds();for(const p of points)b.extend(lngLat(p));const tl=opts.paddingTopLeft||opts.padding||[40,40],br=opts.paddingBottomRight||opts.padding||[40,40];this.native.fitBounds(b,{maxZoom:opts.maxZoom||17,padding:{left:tl[0],top:tl[1],right:br[0],bottom:br[1]},duration:300});return this;}
 closePopup(){this.popup?.remove();return this;}
}
class Group{constructor(){this.items=new Set();this.map=null;}addTo(map){this._attach(map);return this;}_attach(map){this.map=map;for(const i of this.items)i._attach(map);}_detach(){for(const i of this.items)i._detach();this.map=null;}add(item){this.items.add(item);if(this.map)item._attach(this.map);}clearLayers(){for(const i of this.items)i._detach();this.items.clear();return this;}}
class Layer{constructor(){this.id=++sequence;this.map=null;}addTo(target){target instanceof Group?target.add(this):this._attach(target);return this;}remove(){this._detach();return this;}bindTooltip(t){this.tooltip=t;return this;}on(event,fn){if(event==='click')this.click=fn;return this;}}
class Shape extends Layer{
 constructor(kind,points,opts={}){super();this.kind=kind;this.points=points;this.opts=opts;}
 _attach(map){this.map=map;map.shapes.add(this);map.queue();}_detach(){if(this.map){this.map.shapes.delete(this);this.map.queue();this.map=null;}}
 setLatLngs(p){this.points=p;this.map?.queue();return this;}setLatLng(p){this.points=p;this.map?.queue();return this;}setRadius(r){this.opts.radius=r;this.map?.queue();return this;}
 toFeature(){const o=this.opts,properties={kind:this.kind,color:o.color||'#1a73e8',weight:o.weight??6,opacity:o.opacity??1,fill:o.fillColor||o.color||'#1a73e8',fillOpacity:o.fillOpacity??1,radius:o.radius??7};let geometry;
 if(this.kind==='line'){if(this.points.length<2)return null;geometry={type:'LineString',coordinates:this.points.map(lngLat)};}
 else if(this.kind==='dot')geometry={type:'Point',coordinates:lngLat(this.points)};
 else{const [lng,lat]=lngLat(this.points),radius=o.radius||0,ring=[];if(!radius)return null;for(let i=0;i<=40;i++){const a=i/40*Math.PI*2;ring.push([lng+radius*Math.cos(a)/(111195*Math.max(.01,Math.cos(lat*Math.PI/180))),lat+radius*Math.sin(a)/111195]);}ring[ring.length-1]=ring[0];geometry={type:'Polygon',coordinates:[ring]};}
 return feature(this.id,geometry,properties);}
}
class Pin extends Layer{
 constructor(point,opts={}){super();this.point=point;this.opts=opts;this.element=document.createElement('div');this.setIcon(opts.icon||{html:'',iconSize:[12,12],iconAnchor:[6,6]});if(opts.interactive===false)this.element.style.pointerEvents='none';}
 setIcon(icon){this.opts.icon=icon;this.element.className=icon.className||'';this.element.innerHTML=icon.html||'';const size=icon.iconSize||[32,32];this.element.style.width=size[0]+'px';this.element.style.height=size[1]+'px';return this;}
 _attach(map){if(this.map===map)return;this._detach();this.map=map;const size=this.opts.icon?.iconSize||[32,32],a=this.opts.icon?.iconAnchor||[size[0]/2,size[1]/2];this.marker=new root.maplibregl.Marker({element:this.element,anchor:'center',offset:[size[0]/2-a[0],size[1]/2-a[1]]}).setLngLat(lngLat(this.point)).addTo(map.native);if(this.tooltip)this.element.title=text(this.tooltip);if(this.popupContent)this.bindPopup(this.popupContent);}
 _detach(){this.marker?.remove();this.marker=null;this.map=null;}setLatLng(p){this.point=p;this.marker?.setLngLat(lngLat(p));return this;}
 bindPopup(content){this.popupContent=content;if(this.marker){const popup=new root.maplibregl.Popup({offset:18});typeof content==='string'?popup.setHTML(content):popup.setDOMContent(content);this.marker.setPopup(popup);}return this;}
}
class Popup{constructor(){this.popup=new root.maplibregl.Popup();}setLatLng(p){this.popup.setLngLat(lngLat(p));return this;}setContent(c){typeof c==='string'?this.popup.setHTML(c):this.popup.setDOMContent(c);return this;}openOn(map){map.closePopup();map.popup=this.popup;this.popup.addTo(map.native);return this;}}
root.TerraMap={map:(id,o)=>new MapView(id,o),layerGroup:()=>new Group(),polyline:(p,o)=>new Shape('line',p,o),circle:(p,o)=>new Shape('area',p,o),circleMarker:(p,o)=>new Shape('dot',p,o),marker:(p,o)=>new Pin(p,o),popup:()=>new Popup(),divIcon:o=>o,latLngBounds:p=>p};
})(globalThis);
