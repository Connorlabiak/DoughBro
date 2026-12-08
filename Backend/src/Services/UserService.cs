using DoughBro.src.Models;
using DoughBro.src.Repositories.Interfaces;
using DoughBro.src.Services.Interfaces;

namespace DoughBro.src.Services
{
    using DoughBro.src.DTOs;
    public class UserService : IUserService
    {
        private readonly IUserRepository _userRepository;

        public UserService(IUserRepository userRepository)
        {
            _userRepository = userRepository;
        }

        public Task CreateProfileIfMissingAsync(string userId, CreateUserProfileRequest request)
        {
            string firstName = request.FirstName.Trim();
            string email = request.Email.Trim();
            if (string.IsNullOrWhiteSpace(firstName) || string.IsNullOrWhiteSpace(email))
            {
                throw new ArgumentException("First name and email are required.");
            }

            return _userRepository.CreateProfileIfMissingAsync(new UserModel
            {
                Id = userId,
                FirstName = firstName,
                Email = email,
                CreatedAt = DateTime.UtcNow,
            });
        }

        public async Task<IEnumerable<PlaidAccessTokenModel>?> FetchPlaidAccessTokens(string userId)
        {
            return await _userRepository.FetchPlaidAccessTokens(userId);
        }

        public Task SavePlaidAccessToken(PlaidAccessTokenModel token)
        {
            return _userRepository.SavePlaidAccessToken(token);
        }

        public Task UpdatePlaidCursor(PlaidAccessTokenModel token, string currentCursor)
        {
            return _userRepository.UpdatePlaidCursor(token, currentCursor);
        }
    }
}
