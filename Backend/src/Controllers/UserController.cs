using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using DoughBro.src.DTOs;
using DoughBro.src.Extensions;
using DoughBro.src.Services.Interfaces;

namespace DoughBro.src.Controllers
{
    [ApiController]
    [Route("api/users")]
    [Authorize]
    public class UserController : ControllerBase
    {
        private readonly IUserService _userService;

        public UserController(IUserService userService)
        {
            _userService = userService;
        }

        [HttpPost]
        public async Task<IActionResult> CreateProfile([FromBody] CreateUserProfileRequest request)
        {
            string? userId = User.GetUserId();
            if (userId is null)
            {
                return Unauthorized("User ID not found in claims.");
            }

            string? email = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
                            ?? User.FindFirst("email")?.Value;
            if (email is null)
            {
                return Unauthorized("Email not found in claims.");
            }

            try
            {
                request.Email = email;
                await _userService.CreateProfileIfMissingAsync(userId, request);
                return NoContent();
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpGet]
        public IActionResult GetProfile()
        {
            string? firebaseUid = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                              ?? User.FindFirst("sub")?.Value;
            if (firebaseUid is null)
            {
                return Unauthorized("User ID not found in claims.");
            }

            return Ok(new { Message = "Authenticated!", UserId = firebaseUid });
        }
    }
}
