import { enhance } from "./tone";
self.onmessage = ({ data: { image, mode } }) => {
  enhance(image.data, image.width, image.height, mode);
  self.postMessage(image, { transfer: [image.data.buffer] });
};
