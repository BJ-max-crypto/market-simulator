module.exports = {
  basePath: '/workspace',
  async redirects() {
    return [{ source: '/', destination: '/workspace', permanent: false, basePath: false }];
  },
};
