export const resolveNotificationRoute = (route) => {
  if (typeof route !== 'string') return '/(screens)/notifications';
  const normalized = route.trim();
  if (!normalized.startsWith('/') || normalized.startsWith('//') || normalized.includes('{{')) return '/(screens)/notifications';
  if (/^\/(field-officer\/)?tasks(?:\/|$)/.test(normalized)) return '/(tabs)/tasks';
  if (normalized.startsWith('/kyc')) return '/(screens)/kyc-details';
  if (['/dashboard','/home'].includes(normalized)) return '/(tabs)/home';
  const fieldProject = normalized.match(/^\/field-projects\/([^/?]+)/);
  if (fieldProject) return { pathname:'/projects/[id]', params:{id:fieldProject[1],tab:/meetings|follow-ups/.test(normalized)?'activity':'overview'} };
  if (/^\/projects\/[^/?]+$/.test(normalized)) return normalized;
  if (['/(tabs)/tasks','/(tabs)/home','/(tabs)/requests','/(tabs)/projects','/(screens)/notifications','/(screens)/kyc-details'].includes(normalized)) return normalized;
  return '/(screens)/notifications';
};
