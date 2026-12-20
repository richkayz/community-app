export type DeliveryStatus = "sent" | "not_configured";

export interface VerificationDeliveryMessage {
  recipient: string;
  token: string;
  expiresAt: Date;
}

export type PasswordResetDeliveryMessage = VerificationDeliveryMessage;

export interface AuthDeliveryProvider {
  sendEmailVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus>;
  sendPhoneVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus>;
  sendPasswordResetEmail(message: PasswordResetDeliveryMessage): Promise<DeliveryStatus>;
  sendPasswordResetPhone(message: PasswordResetDeliveryMessage): Promise<DeliveryStatus>;
}

export class UnconfiguredAuthDeliveryProvider implements AuthDeliveryProvider {
  async sendEmailVerification(): Promise<DeliveryStatus> {
    return "not_configured";
  }

  async sendPhoneVerification(): Promise<DeliveryStatus> {
    return "not_configured";
  }

  async sendPasswordResetEmail(): Promise<DeliveryStatus> {
    return "not_configured";
  }

  async sendPasswordResetPhone(): Promise<DeliveryStatus> {
    return "not_configured";
  }
}
