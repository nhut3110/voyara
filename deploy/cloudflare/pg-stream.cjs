// Use the supported Workers Node net/tls implementation. The legacy
// pg-cloudflare STARTTLS wrapper closes early against Supavisor in this runtime.
const net = require('node:net');
const tls = require('node:tls');
exports.getStream = () => new net.Socket();
exports.getSecureStream = (options) => tls.connect(options);
