// Exaxmples of usage:
//* 1. In a background image: <div style={{backgroundImage: `url('${toAbsoluteUrl('media/misc/pattern-1.jpg')}')`}}>...
//* 2. In img tag: <img src={toAbsoluteUrl('media/avatars/300-2.jpg')} />
// Always rooted at the app's base, so it also works on nested routes (/l/:token).
const toAbsoluteUrl = (pathname: string): string => {
  const baseUrl = import.meta.env.BASE_URL || '/';
  return `${baseUrl.replace(/\/$/, '')}/${pathname.replace(/^\//, '')}`;
};

export { toAbsoluteUrl };
