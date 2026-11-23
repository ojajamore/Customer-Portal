type AlertPayload = {
  reference: string;
  type: string;
  priority: string;
};

export const enqueueAlert = async (payload: AlertPayload): Promise<void> => {
  strapi.log.info(`urgent-alert ${payload.reference} ${payload.type} ${payload.priority}`);
};

type UploadQuotaAlertPayload = {
  totalBytes: number;
  thresholdBytes: number;
  capBytes: number;
};

export const enqueueUploadQuotaAlert = async (payload: UploadQuotaAlertPayload): Promise<void> => {
  strapi.log.info(
    `upload-quota-alert ${payload.totalBytes} ${payload.thresholdBytes} ${payload.capBytes}`,
  );
};

export default { enqueueAlert, enqueueUploadQuotaAlert };
