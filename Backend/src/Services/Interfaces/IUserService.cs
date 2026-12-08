using DoughBro.src.Models;

namespace DoughBro.src.Services.Interfaces
{
    using DoughBro.src.DTOs;
    public interface IUserService
    {
        /// <summary>
        /// Creates a profile for the authenticated user when one does not exist.
        /// </summary>
        /// <param name="userId">The authenticated Firebase user ID.</param>
        /// <param name="request">The profile information supplied at signup.</param>
        Task CreateProfileIfMissingAsync(string userId, CreateUserProfileRequest request);

        /// <summary>
        /// Saves the Plaid access token for a user to Firestore.
        /// </summary>
        /// <param name="token"> The access token.</param>
        /// <returns></returns>
        Task SavePlaidAccessToken(PlaidAccessTokenModel token);

        /// <summary>
        /// Fetches all Plaid access tokens for a user from Firestore.
        /// </summary>
        /// <param name="userId"></param>
        /// <returns></returns>
        public Task<IEnumerable<PlaidAccessTokenModel>?> FetchPlaidAccessTokens(string userId);

        /// <summary>
        /// Updates the Plaid cursor for a given access token in Firestore.
        /// </summary>
        /// <param name="token">The targeted token</param>
        /// <param name="currentCursor">The most recent cursor</param>
        /// <returns></returns>
        public Task UpdatePlaidCursor(PlaidAccessTokenModel token, string currentCursor);
    }
}
