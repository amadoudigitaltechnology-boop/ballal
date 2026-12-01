// Carte gratuite (OpenStreetMap + Leaflet) qui montre le livreur en direct.
import { type ComponentType, type Ref, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

type WebViewHandle = { injectJavaScript: (js: string) => void };
// Les types de react-native-webview ne suivent pas encore React 19 : on décrit ici les props utilisées.
const WV = WebView as unknown as ComponentType<{
  ref?: Ref<WebViewHandle>;
  originWhitelist: string[];
  source: { html: string; baseUrl: string };
  onLoadEnd: () => void;
  javaScriptEnabled: boolean;
  scrollEnabled: boolean;
}>;

const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;background:#E5E7EB}.moto{background:#FF6A00;color:#fff;border:3px solid #fff;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font:700 12px sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)}</style>
</head><body><div id="m"></div><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([9.6412,-13.5784],13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var mk=null;
window.setPos=function(lat,lng){var ic=L.divIcon({className:'',html:'<div class="moto">GO</div>',iconSize:[34,34],iconAnchor:[17,17]});
if(!mk){mk=L.marker([lat,lng],{icon:ic}).addTo(map);map.setView([lat,lng],15);}else{mk.setLatLng([lat,lng]);map.panTo([lat,lng]);}};
</script></body></html>`;

export function LiveMap({ lat, lng, height = 220 }: { lat: number; lng: number; height?: number }) {
  const ref = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  useEffect(() => {
    if (ready.current) ref.current?.injectJavaScript(`window.setPos(${lat},${lng});true;`);
  }, [lat, lng]);
  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden' }}>
      <WV
        ref={ref}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://bitiki.app' }}
        onLoadEnd={() => {
          ready.current = true;
          ref.current?.injectJavaScript(`window.setPos(${lat},${lng});true;`);
        }}
        javaScriptEnabled
        scrollEnabled={false}
      />
    </View>
  );
}
