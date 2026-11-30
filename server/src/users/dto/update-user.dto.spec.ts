import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateUserDto } from './update-user.dto';

/**
 * UpdateUserDto (2026-11-30): mo phong dung ValidationPipe global (transform: true) —
 * plainToInstance chay @Transform truoc, roi validate.
 */
async function check(body: Record<string, unknown>) {
  const dto = plainToInstance(UpdateUserDto, body);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors, props: errors.map((e) => e.property) };
}

describe('UpdateUserDto', () => {
  describe('fullName', () => {
    it('trims spaces at both ends and keeps the trimmed value', async () => {
      const { dto, errors } = await check({ fullName: '  Huyen Vo  ' });
      expect(errors).toHaveLength(0);
      expect(dto.fullName).toBe('Huyen Vo');
    });

    it.each(['', '   ', '\t\n'])('rejects an empty / whitespace-only name (%j)', async (name) => {
      const { props, errors } = await check({ fullName: name });
      expect(props).toEqual(['fullName']);
      expect(Object.values(errors[0].constraints ?? {})).toContain('Name cannot be empty.');
    });

    it('rejects a name longer than 100 characters, accepts exactly 100', async () => {
      expect((await check({ fullName: 'a'.repeat(101) })).props).toEqual(['fullName']);
      expect((await check({ fullName: 'a'.repeat(100) })).errors).toHaveLength(0);
    });

    it('rejects a non-string name', async () => {
      expect((await check({ fullName: 123 })).props).toEqual(['fullName']);
    });

    it('omitting fullName is allowed (birthday-only update)', async () => {
      expect((await check({ birthday: '2000-01-31' })).errors).toHaveLength(0);
    });
  });

  describe('avatar', () => {
    it.each([
      'https://res.cloudinary.com/demo/image/upload/v1/snapget/avatar.jpg',
      'https://lh3.googleusercontent.com/a/ACg8ocK=s96-c',
    ])('accepts %s', async (avatar) => {
      expect((await check({ avatar })).errors).toHaveLength(0);
    });

    it.each([
      'http://res.cloudinary.com/demo/image/upload/a.jpg', // khong https
      'https://evil.example.com/a.jpg', // host la
      'https://res.cloudinary.com.evil.com/a.jpg', // gia mao hau to
      'https://googleusercontent.com/a.jpg', // thieu subdomain
      'javascript:alert(1)',
      'not a url',
      '',
    ])('rejects %j', async (avatar) => {
      const { props, errors } = await check({ avatar });
      expect(props).toEqual(['avatar']);
      expect(Object.values(errors[0].constraints ?? {})).toContain(
        'Avatar must be an image uploaded through Snapget.',
      );
    });
  });

  it('still rejects unknown fields (forbidNonWhitelisted)', async () => {
    expect((await check({ fullName: 'A', email: 'x@y.z' })).props).toEqual(['email']);
  });
});
