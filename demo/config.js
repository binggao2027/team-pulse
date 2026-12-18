/* 演示专用配置：全部为虚构团队与虚构数据，可放心公开。 */
window.TEAM_CONFIG = {
  brand: {
    name: '远航科技 · 产品增长组',
    shortName: '进展同步',
    appName: '工作日记',
    slogan: '聚焦要事，一句话同步进展'
  },
  workspace: {
    endpoint: 'https://demo.local',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: 'demo-only',
    shareCode: 'DEMO0000',
    appUrl: ''
  },
  members: [
    { name: '陈思远', role: '负责人' },
    { name: '林悦', role: '产品' },
    { name: '赵启明', role: '研发' },
    { name: '周然', role: '市场' },
    { name: '吴桐', role: '客户成功' }
  ],
  modules: {
    daily: true, projects: true, comments: true, likes: true,
    ai: false, reminderPanel: true, shareImage: true, shareLink: true
  },
  reminder: { enabled: true, time: '17:00', workdaysOnly: true },
  preset: 'department',
  demo: true
};
