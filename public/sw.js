// Lets browsers offer to install the app. Data always comes from the network.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('fetch',()=>{});
