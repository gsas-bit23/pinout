/* Compiles one Standard JSON input, then gets thrown away by the page. */
importScripts('/solc/soljson.js')
const compile = Module.cwrap('solidity_compile', 'string', ['string', 'number', 'number'])
onmessage = (e) => postMessage(compile(e.data, 0, 0))
