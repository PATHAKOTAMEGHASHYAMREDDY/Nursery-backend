import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

// Create transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_APP_PASSWORD
  }
});

// Verify connection
transporter.verify((error, success) => {
  if (error) {
    console.error('❌ Email configuration error:', error.message);
  } else {
    console.log('✅ Email service ready');
  }
});

/**
 * Send OTP email for login/registration
 */
export const sendOTPEmail = async (to, otp, purpose = 'login') => {
  const subjects = {
    login: 'Your Login OTP - Green Nursery',
    register: 'Verify Your Email - Green Nursery',
    reset: 'Password Reset OTP - Green Nursery'
  };

  const mailOptions = {
    from: `"${process.env.EMAIL_FROM_NAME}" <${process.env.EMAIL_FROM_ADDRESS}>`,
    to,
    subject: subjects[purpose] || 'OTP Verification - Green Nursery',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body {
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
            }
            .container {
              background: #ffffff;
              border-radius: 10px;
              padding: 30px;
              box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
            }
            .logo {
              font-size: 32px;
              color: #16a34a;
              font-weight: bold;
              margin-bottom: 10px;
            }
            .otp-box {
              background: #f0fdf4;
              border: 2px solid #16a34a;
              border-radius: 8px;
              padding: 20px;
              text-align: center;
              margin: 30px 0;
            }
            .otp-code {
              font-size: 36px;
              font-weight: bold;
              color: #16a34a;
              letter-spacing: 8px;
              margin: 10px 0;
            }
            .message {
              color: #666;
              margin: 20px 0;
            }
            .warning {
              background: #fef3c7;
              border-left: 4px solid #f59e0b;
              padding: 15px;
              margin: 20px 0;
              border-radius: 4px;
            }
            .footer {
              text-align: center;
              color: #999;
              font-size: 12px;
              margin-top: 30px;
              padding-top: 20px;
              border-top: 1px solid #eee;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo">🌿 Green Nursery</div>
              <p style="color: #666;">Your trusted plant shop</p>
            </div>

            <h2 style="color: #16a34a;">Verification Code</h2>
            
            <p class="message">
              ${purpose === 'login' ? 'You requested to login to your account.' : 
                purpose === 'register' ? 'Welcome! Please verify your email to complete registration.' :
                'You requested to reset your password.'}
            </p>

            <div class="otp-box">
              <p style="margin: 0; color: #666; font-size: 14px;">Your OTP Code</p>
              <div class="otp-code">${otp}</div>
              <p style="margin: 0; color: #666; font-size: 14px;">Valid for 10 minutes</p>
            </div>

            <p class="message">
              Enter this code to ${purpose === 'login' ? 'login to your account' : 
                                  purpose === 'register' ? 'verify your email' :
                                  'reset your password'}.
            </p>

            <div class="warning">
              <strong>⚠️ Security Notice:</strong>
              <ul style="margin: 10px 0; padding-left: 20px;">
                <li>Never share this code with anyone</li>
                <li>Green Nursery will never ask for your OTP</li>
                <li>This code expires in 10 minutes</li>
              </ul>
            </div>

            <p class="message">
              If you didn't request this code, please ignore this email and your account will remain secure.
            </p>

            <div class="footer">
              <p>© 2024 Green Nursery. All rights reserved.</p>
              <p>This is an automated email. Please do not reply.</p>
            </div>
          </div>
        </body>
      </html>
    `
  };

  try {
    // Log OTP in development mode ONLY
    if (process.env.NODE_ENV === 'development') {
      console.log('\n' + '='.repeat(60));
      console.log(`📧 OTP EMAIL (${purpose.toUpperCase()}) - DEVELOPMENT ONLY`);
      console.log('='.repeat(60));
      console.log(`To: ${to}`);
      console.log(`OTP Code: ${otp}`);
      console.log(`Valid for: 10 minutes`);
      console.log('='.repeat(60) + '\n');
      console.log('⚠️  WARNING: OTPs will NOT be logged in production!');
    }
    
    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('❌ Email send error:', error.message);
    throw new Error(`Failed to send email: ${error.message}`);
  }
};

/**
 * Send welcome email after successful registration
 */
export const sendWelcomeEmail = async (to, name) => {
  const mailOptions = {
    from: `"${process.env.EMAIL_FROM_NAME}" <${process.env.EMAIL_FROM_ADDRESS}>`,
    to,
    subject: 'Welcome to Green Nursery! 🌿',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body {
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
            }
            .container {
              background: #ffffff;
              border-radius: 10px;
              padding: 30px;
              box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
            }
            .logo {
              font-size: 32px;
              color: #16a34a;
              font-weight: bold;
              margin-bottom: 10px;
            }
            .button {
              display: inline-block;
              padding: 12px 30px;
              background: #16a34a;
              color: white !important;
              text-decoration: none;
              border-radius: 6px;
              margin: 20px 0;
            }
            .footer {
              text-align: center;
              color: #999;
              font-size: 12px;
              margin-top: 30px;
              padding-top: 20px;
              border-top: 1px solid #eee;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo">🌿 Green Nursery</div>
            </div>

            <h2 style="color: #16a34a;">Welcome to Green Nursery, ${name}! 🎉</h2>
            
            <p>Thank you for joining our community of plant lovers! We're excited to have you here.</p>

            <p>At Green Nursery, you'll discover:</p>
            <ul>
              <li>🌱 Wide variety of healthy plants</li>
              <li>🚚 Fast and secure delivery</li>
              <li>💚 Expert plant care tips</li>
              <li>🎁 Exclusive offers and discounts</li>
            </ul>

            <div style="text-align: center;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/products" class="button">
                Start Shopping
              </a>
            </div>

            <p>If you have any questions, our support team is always here to help!</p>

            <div class="footer">
              <p>© 2024 Green Nursery. All rights reserved.</p>
              <p>Happy Planting! 🌿</p>
            </div>
          </div>
        </body>
      </html>
    `
  };

  try {
    await transporter.sendMail(mailOptions);
    return { success: true };
  } catch (error) {
    console.error('Welcome email error:', error);
    // Don't throw error for welcome email failure
    return { success: false };
  }
};

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );

const rupees = (value) => `₹${Number(value || 0).toFixed(2)}`;

/**
 * Send order confirmation after the order is saved.
 * Never throws: an email problem must not affect the order.
 */
export const sendOrderConfirmationEmail = async (to, { name, order, items }) => {
  const itemRows = items
    .map(
      (item) => `
        <tr>
          <td style="padding: 8px 0;">${escapeHtml(item.name)} × ${item.quantity}</td>
          <td style="padding: 8px 0; text-align: right;">${rupees(item.subtotal)}</td>
        </tr>`
    )
    .join('');
  const totalRow = (label, value) => `
        <tr>
          <td style="padding: 4px 0; color: #666;">${label}</td>
          <td style="padding: 4px 0; text-align: right;">${value}</td>
        </tr>`;
  const websiteUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim();

  try {
    await transporter.sendMail({
      from: `"${process.env.EMAIL_FROM_NAME}" <${process.env.EMAIL_FROM_ADDRESS}>`,
      to,
      subject: `Order ${order.order_number} received - Green Nursery`,
      html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <p style="font-size: 28px; color: #16a34a; font-weight: bold; text-align: center;">🌿 Green Nursery</p>
          <h2 style="color: #16a34a;">Thank you for your order!</h2>
          <p>Hi ${escapeHtml(name || 'there')}, we have received your order <strong>${escapeHtml(order.order_number)}</strong>.</p>
          <table style="width: 100%; border-collapse: collapse;">
            ${itemRows}
            <tr><td colspan="2" style="border-top: 1px solid #eee;"></td></tr>
            ${totalRow('Subtotal', rupees(order.subtotal))}
            ${Number(order.discount_amount) > 0 ? totalRow('Discount', `-${rupees(order.discount_amount)}`) : ''}
            ${totalRow('Shipping', Number(order.shipping_charge) > 0 ? rupees(order.shipping_charge) : 'Free')}
            ${Number(order.tax_amount) > 0 ? totalRow('GST (18%)', rupees(order.tax_amount)) : ''}
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Total</td>
              <td style="padding: 8px 0; font-weight: bold; text-align: right;">${rupees(order.total_amount)}</td>
            </tr>
          </table>
          <p><strong>Delivery address</strong><br>
            ${escapeHtml(order.shipping_name)}<br>
            ${escapeHtml(order.shipping_address)}<br>
            ${escapeHtml(order.shipping_city)}, ${escapeHtml(order.shipping_state)} - ${escapeHtml(order.shipping_pin)}
          </p>
          <p style="text-align: center;">
            <a href="${websiteUrl}/track-order" style="display: inline-block; padding: 12px 30px; background: #16a34a; color: #fff; text-decoration: none; border-radius: 6px;">Track your order</a>
          </p>
        </body>
      </html>`,
    });
    return { success: true };
  } catch (error) {
    console.error('Order confirmation email error:', error.message);
    return { success: false };
  }
};

export default transporter;
